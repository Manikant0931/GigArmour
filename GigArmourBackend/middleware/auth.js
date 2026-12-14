const { getAuth } = require("@clerk/express");
const User = require("../models/User");
const Session = require("../models/Session");
const { verifyAccessToken, evaluateSessionValidity } = require("../services/sessionService");

const ACTIVITY_WRITE_THROTTLE_MS = 30 * 1000;

const extractBearerToken = (req) => {
  const header = req.headers.authorization || req.headers.Authorization;
  if (typeof header === "string" && header.startsWith("Bearer ")) {
    return header.slice(7).trim();
  }
  return null;
};

/**
 * Attempts to authenticate using GigArmour's 15m app Access JWT + MongoDB Session.
 * Returns:
 * - { status: "ok", user, session, clerkId }
 * - { status: "expired" | "invalid", code, message }
 * - { status: "none" } (no bearer token, or token is not an app JWT — e.g. Clerk JWT)
 */
const authenticateAppJwt = async (req) => {
  const token = extractBearerToken(req);
  if (!token) return { status: "none" };

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch (err) {
    if (err?.name === "TokenExpiredError") {
      // Distinguish expired GigArmour JWT from a Clerk JWT by checking unverified issuer
      try {
        const parts = token.split(".");
        if (parts.length === 3) {
          const decoded = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
          if (decoded?.iss === "gigarmour" && decoded?.typ === "access") {
            return {
              status: "expired",
              code: "ACCESS_TOKEN_EXPIRED",
              message: "Access token expired"
            };
          }
        }
      } catch {
        // Not a decodable JWT
      }
    }
    return { status: "none" };
  }

  if (payload?.typ !== "access" || !payload?.sid || !payload?.sub) {
    return { status: "none" };
  }

  const session = await Session.findById(payload.sid);
  const nowMs = Date.now();
  const validity = evaluateSessionValidity(session, nowMs);
  if (!validity.valid) {
    if (session && !session.revokedAt) {
      session.revokedAt = new Date(nowMs);
      session.revokedReason = validity.code.toLowerCase();
      await session.save();
    }
    return {
      status: "invalid",
      code: validity.code,
      message: validity.message
    };
  }

  const user = await User.findById(session.userId);
  if (!user) {
    return { status: "invalid", code: "USER_NOT_FOUND", message: "User not found" };
  }

  // Throttle DB activity updates to every 30s
  const lastMs = session.lastActivityAt ? new Date(session.lastActivityAt).getTime() : 0;
  if (nowMs - lastMs >= ACTIVITY_WRITE_THROTTLE_MS) {
    const now = new Date(nowMs);
    session.lastActivityAt = now;
    await Promise.all([
      Session.updateOne({ _id: session._id }, { $set: { lastActivityAt: now } }),
      User.updateOne({ _id: user._id }, { $set: { lastActiveAt: now } })
    ]);
  }

  return {
    status: "ok",
    user,
    session,
    clerkId: user.clerkId || payload.clerkId
  };
};

/**
 * Strictly requires a valid Clerk session (used on POST /api/auth/session exchange).
 */
const requireClerkIdentity = (req, res, next) => {
  const { userId, sessionId } = getAuth(req);
  if (!userId) {
    return res.status(401).json({ error: "Clerk authentication required" });
  }
  req.clerkId = userId;
  req.clerkSessionId = sessionId || null;
  return next();
};

/**
 * Accepts a valid GigArmour app Access JWT (+ active MongoDB Session) OR falls back
 * to a verified Clerk session (used for /auth/me, /auth/onboarding before onboarding completes).
 */
const requireClerkSession = async (req, res, next) => {
  try {
    const appAuth = await authenticateAppJwt(req);
    if (appAuth.status === "ok") {
      req.clerkId = appAuth.clerkId;
      req.user = appAuth.user;
      req.session = appAuth.session;
      return next();
    }
    if (appAuth.status === "expired" || appAuth.status === "invalid") {
      return res.status(401).json({ error: appAuth.message, code: appAuth.code });
    }

    const { userId, sessionId } = getAuth(req);
    if (!userId) {
      return res.status(401).json({ error: "Authentication required" });
    }
    req.clerkId = userId;
    req.clerkSessionId = sessionId || null;
    return next();
  } catch {
    return res.status(500).json({ error: "Authentication lookup failed" });
  }
};

/**
 * Protects all application API routes. Verifies GigArmour Access JWT + active Session
 * (including admin 8h hard expiry & 20m idle timeout) or verified Clerk session fallback.
 */
const requireAuth = async (req, res, next) => {
  try {
    const appAuth = await authenticateAppJwt(req);
    if (appAuth.status === "ok") {
      const user = appAuth.user;
      if (!user.isOnboarded && user.role !== "admin") {
        return res.status(403).json({
          error: "Complete rider onboarding first",
          code: "ONBOARDING_REQUIRED"
        });
      }
      req.clerkId = appAuth.clerkId;
      req.user = user;
      req.session = appAuth.session;
      return next();
    }

    if (appAuth.status === "expired" || appAuth.status === "invalid") {
      return res.status(401).json({ error: appAuth.message, code: appAuth.code });
    }

    const { userId } = getAuth(req);
    if (!userId) {
      return res.status(401).json({ error: "Authentication required" });
    }

    const user = await User.findOne({ clerkId: userId });
    if (!user) {
      return res.status(403).json({
        error: "Complete rider onboarding first",
        code: "ONBOARDING_REQUIRED"
      });
    }
    if (!user.isOnboarded && user.role !== "admin") {
      return res.status(403).json({
        error: "Complete rider onboarding first",
        code: "ONBOARDING_REQUIRED"
      });
    }

    req.clerkId = userId;
    req.user = user;
    return next();
  } catch {
    return res.status(500).json({ error: "Authentication lookup failed" });
  }
};

const requireAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({ error: "Admin access required" });
  }
  return next();
};

module.exports = {
  requireClerkIdentity,
  requireClerkSession,
  requireAuth,
  requireAdmin
};
