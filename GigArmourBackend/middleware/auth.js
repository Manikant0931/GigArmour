const { getAuth } = require("@clerk/express");
const User = require("../models/User");

const SESSION_IDLE_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
const ACTIVE_TOUCH_THROTTLE_MS = 30 * 1000; // Write lastActiveAt at most every 30s

const isSessionRevoked = (user, sessionId) =>
  Boolean(user && sessionId && user.revokedSessionId && user.revokedSessionId === sessionId);

const isSessionIdleExpired = (user, sessionId, nowMs = Date.now()) => {
  if (!user || !sessionId || !user.lastSessionId || !user.lastActiveAt) {
    return false;
  }
  if (user.lastSessionId !== sessionId) {
    // New Clerk session — never treat as expired
    return false;
  }
  const lastActiveMs = new Date(user.lastActiveAt).getTime();
  return Number.isFinite(lastActiveMs) && nowMs - lastActiveMs >= SESSION_IDLE_TIMEOUT_MS;
};

const touchUserActivity = async (user, sessionId, nowMs = Date.now()) => {
  if (!user || (sessionId && user.lastSessionId && user.lastSessionId !== sessionId)) {
    return;
  }
  const lastActiveMs = user.lastActiveAt ? new Date(user.lastActiveAt).getTime() : 0;
  if (nowMs - lastActiveMs >= ACTIVE_TOUCH_THROTTLE_MS) {
    user.lastActiveAt = new Date(nowMs);
    await User.updateOne({ _id: user._id }, { $set: { lastActiveAt: user.lastActiveAt } });
  }
};

const sendSessionExpired = (res) =>
  res.status(401).json({
    error: "Session expired after 5 minutes of inactivity. Please sign in again.",
    code: "SESSION_EXPIRED"
  });

const requireClerkSession = async (req, res, next) => {
  const { userId, sessionId } = getAuth(req);

  if (!userId) {
    return res.status(401).json({ error: "Authentication required" });
  }

  req.clerkId = userId;
  req.sessionId = sessionId || null;

  try {
    const user = await User.findOne({ clerkId: userId }).select(
      "_id lastSessionId revokedSessionId lastActiveAt"
    );
    if (user) {
      if (isSessionRevoked(user, req.sessionId) || isSessionIdleExpired(user, req.sessionId)) {
        return sendSessionExpired(res);
      }
      await touchUserActivity(user, req.sessionId);
    }
    return next();
  } catch {
    return res.status(500).json({ error: "Authentication lookup failed" });
  }
};

const requireAuth = async (req, res, next) => {
  const { userId, sessionId } = getAuth(req);

  if (!userId) {
    return res.status(401).json({ error: "Authentication required" });
  }

  try {
    const user = await User.findOne({ clerkId: userId });

    if (!user) {
      return res.status(403).json({
        error: "Complete rider onboarding first",
        code: "ONBOARDING_REQUIRED"
      });
    }

    if (isSessionRevoked(user, sessionId || null) || isSessionIdleExpired(user, sessionId || null)) {
      return sendSessionExpired(res);
    }

    if (!user.isOnboarded && user.role !== "admin") {
      return res.status(403).json({
        error: "Complete rider onboarding first",
        code: "ONBOARDING_REQUIRED"
      });
    }

    await touchUserActivity(user, sessionId || null);

    req.clerkId = userId;
    req.sessionId = sessionId || null;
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
  SESSION_IDLE_TIMEOUT_MS,
  isSessionRevoked,
  isSessionIdleExpired,
  requireClerkSession,
  requireAuth,
  requireAdmin
};
