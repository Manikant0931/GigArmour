const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const Session = require("../models/Session");
const User = require("../models/User");
const { hashClientIp, fingerprintUserAgent } = require("../utils/fraudFingerprint");

const REFRESH_COOKIE_NAME = "ga_refresh";
const ACCESS_TOKEN_EXPIRES_IN = "15m";
const ACCESS_TOKEN_TTL_SEC = 15 * 60;
const RIDER_SLIDING_MS = 14 * 24 * 60 * 60 * 1000; // 14 days sliding
const RIDER_ABSOLUTE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days hard cap
const ADMIN_ABSOLUTE_MS = 8 * 60 * 60 * 1000; // 8 hours hard cap
const ADMIN_IDLE_TIMEOUT_MS = 20 * 60 * 1000; // 20 minutes idle
const ADMIN_IDLE_WARNING_MS = 60 * 1000; // 60s countdown at minute 19
const MAX_PREVIOUS_HASHES = 20;

const isProduction = process.env.NODE_ENV === "production";
const developmentSecret =
  !isProduction && !process.env.ACCESS_TOKEN_SECRET?.trim()
    ? crypto.randomBytes(32).toString("hex")
    : null;

const getAccessTokenSecret = () => {
  const dedicated = process.env.ACCESS_TOKEN_SECRET?.trim();
  if (isProduction) {
    if (!dedicated || dedicated.length < 32) {
      throw new Error(
        "Startup error: ACCESS_TOKEN_SECRET must be set to at least 32 characters in production"
      );
    }
    return dedicated;
  }

  if (dedicated) return dedicated;
  return developmentSecret;
};

if (isProduction) {
  getAccessTokenSecret();
} else if (!process.env.ACCESS_TOKEN_SECRET?.trim()) {
  console.warn(
    "[SessionService] ACCESS_TOKEN_SECRET is unset; using a process-local development/test key"
  );
}

const hashToken = (rawToken) =>
  crypto.createHash("sha256").update(String(rawToken)).digest("hex");

const generateRefreshToken = () => crypto.randomBytes(48).toString("base64url");

const signAccessToken = ({ userId, clerkId, role, sessionId }) =>
  jwt.sign(
    {
      sub: String(userId),
      clerkId: String(clerkId),
      role,
      sid: String(sessionId),
      typ: "access"
    },
    getAccessTokenSecret(),
    {
      expiresIn: ACCESS_TOKEN_EXPIRES_IN,
      issuer: "gigarmour"
    }
  );

const verifyAccessToken = (token) =>
  jwt.verify(token, getAccessTokenSecret(), { issuer: "gigarmour" });

const isProdEnv = () =>
  process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);

const getRefreshCookieOptions = (role) => {
  const prod = isProdEnv();
  const base = {
    httpOnly: true,
    secure: prod,
    sameSite: prod ? "none" : "lax",
    path: "/api/auth"
  };

  if (role === "rider") {
    // Persistent 14-day sliding cookie for riders
    return {
      ...base,
      maxAge: RIDER_SLIDING_MS
    };
  }

  // Browser session cookie for admins (no Max-Age / Expires)
  return base;
};

const getClearCookieOptions = () => {
  const prod = isProdEnv();
  return {
    httpOnly: true,
    secure: prod,
    sameSite: prod ? "none" : "lax",
    path: "/api/auth"
  };
};

const makeSessionError = (message, code, statusCode = 401) => {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  return error;
};

const evaluateSessionValidity = (session, nowMs = Date.now()) => {
  if (!session) {
    return { valid: false, code: "SESSION_NOT_FOUND", message: "Session not found" };
  }
  if (session.revokedAt) {
    return { valid: false, code: "SESSION_REVOKED", message: "Session has been revoked" };
  }
  if (nowMs >= new Date(session.absoluteExpiresAt).getTime()) {
    return {
      valid: false,
      code: "SESSION_ABSOLUTE_EXPIRED",
      message: "Your session expired for security. Sign in to continue where you left off."
    };
  }
  if (nowMs >= new Date(session.expiresAt).getTime()) {
    return {
      valid: false,
      code: "SESSION_EXPIRED",
      message: "Your session expired for security. Sign in to continue where you left off."
    };
  }
  if (session.role === "admin") {
    const lastActivityMs = new Date(session.lastActivityAt).getTime();
    if (Number.isFinite(lastActivityMs) && nowMs - lastActivityMs >= ADMIN_IDLE_TIMEOUT_MS) {
      return {
        valid: false,
        code: "SESSION_IDLE_TIMEOUT",
        message: "Admin session locked due to inactivity. Please sign in again."
      };
    }
  }
  return { valid: true };
};

const createSessionRecord = async ({ user, clerkId, userAgent = null, ipAddress = null, nowMs = Date.now() }) => {
  const role = user.role === "admin" ? "admin" : "rider";
  const now = new Date(nowMs);
  const absoluteExpiresAt = new Date(
    nowMs + (role === "admin" ? ADMIN_ABSOLUTE_MS : RIDER_ABSOLUTE_MS)
  );
  const expiresAt =
    role === "admin" ? absoluteExpiresAt : new Date(nowMs + RIDER_SLIDING_MS);

  const rawRefreshToken = generateRefreshToken();
  const tokenHash = hashToken(rawRefreshToken);
  const familyId = crypto.randomUUID();

  const session = await Session.create({
    userId: user._id,
    clerkId: clerkId || user.clerkId,
    role,
    familyId,
    tokenHash,
    previousTokenHashes: [],
    expiresAt,
    absoluteExpiresAt,
    lastActivityAt: now,
    deviceFingerprint: fingerprintUserAgent(userAgent),
    ipHash: hashClientIp(ipAddress),
    revokedAt: null,
    revokedReason: null
  });

  const accessToken = signAccessToken({
    userId: user._id,
    clerkId: session.clerkId,
    role,
    sessionId: session._id
  });

  return {
    session,
    accessToken,
    rawRefreshToken,
    cookieOptions: getRefreshCookieOptions(role),
    expiresIn: ACCESS_TOKEN_TTL_SEC
  };
};

const revokeSessionFamily = async (familyId, reason = "reuse_detected", nowMs = Date.now()) => {
  if (!familyId) return;
  await Session.updateMany(
    { familyId, revokedAt: null },
    { $set: { revokedAt: new Date(nowMs), revokedReason: reason } }
  );
};

const rotateRefreshSession = async ({
  rawRefreshToken,
  userAgent = null,
  ipAddress = null,
  extendActivity = true,
  nowMs = Date.now()
}) => {
  if (!rawRefreshToken || typeof rawRefreshToken !== "string") {
    throw makeSessionError("Missing refresh token", "REFRESH_TOKEN_MISSING", 401);
  }

  const presentedHash = hashToken(rawRefreshToken);
  const session = await Session.findOne({ tokenHash: presentedHash });

  if (!session) {
    // Check whether this was a previously rotated refresh token (reuse attack!)
    const reused = await Session.findOne({ previousTokenHashes: presentedHash });
    if (reused) {
      await revokeSessionFamily(reused.familyId, "reuse_detected", nowMs);
      throw makeSessionError(
        "Security alert: refresh token reuse detected. Session revoked.",
        "TOKEN_REUSE_DETECTED",
        401
      );
    }
    throw makeSessionError("Invalid refresh token", "INVALID_REFRESH_TOKEN", 401);
  }

  if (session.revokedAt) {
    await revokeSessionFamily(session.familyId, "revoked_token_reused", nowMs);
    throw makeSessionError("Session revoked. Please sign in again.", "SESSION_REVOKED", 401);
  }

  const validity = evaluateSessionValidity(session, nowMs);
  if (!validity.valid) {
    session.revokedAt = new Date(nowMs);
    session.revokedReason = validity.code.toLowerCase();
    await session.save();
    throw makeSessionError(validity.message, validity.code, 401);
  }

  const user = await User.findById(session.userId);
  if (!user) {
    session.revokedAt = new Date(nowMs);
    session.revokedReason = "user_not_found";
    await session.save();
    throw makeSessionError("User no longer exists", "USER_NOT_FOUND", 401);
  }

  // Rotate token hash and preserve previous hash history for reuse detection
  const nextRawRefreshToken = generateRefreshToken();
  const nextHash = hashToken(nextRawRefreshToken);
  const prevHistory = Array.isArray(session.previousTokenHashes)
    ? [...session.previousTokenHashes, presentedHash].slice(-MAX_PREVIOUS_HASHES)
    : [presentedHash];

  session.previousTokenHashes = prevHistory;
  session.tokenHash = nextHash;
  session.role = user.role === "admin" ? "admin" : "rider";

  if (session.role === "rider") {
    // Slide 14-day window capped by 30-day absolute max
    const absMs = new Date(session.absoluteExpiresAt).getTime();
    session.expiresAt = new Date(Math.min(nowMs + RIDER_SLIDING_MS, absMs));
  } else {
    // Admin hard 8-hour cap never slides past absoluteExpiresAt
    session.expiresAt = session.absoluteExpiresAt;
  }

  if (extendActivity) {
    session.lastActivityAt = new Date(nowMs);
  }
  if (userAgent) session.deviceFingerprint = fingerprintUserAgent(userAgent);
  if (ipAddress) session.ipHash = hashClientIp(ipAddress);

  await session.save();

  const accessToken = signAccessToken({
    userId: user._id,
    clerkId: session.clerkId,
    role: session.role,
    sessionId: session._id
  });

  return {
    session,
    user,
    accessToken,
    rawRefreshToken: nextRawRefreshToken,
    cookieOptions: getRefreshCookieOptions(session.role),
    expiresIn: ACCESS_TOKEN_TTL_SEC
  };
};

const revokeSessionByToken = async (rawRefreshToken, reason = "logout", nowMs = Date.now()) => {
  if (!rawRefreshToken) return null;
  const presentedHash = hashToken(rawRefreshToken);
  const session = await Session.findOne({
    $or: [{ tokenHash: presentedHash }, { previousTokenHashes: presentedHash }]
  });
  if (!session) return null;
  await revokeSessionFamily(session.familyId, reason, nowMs);
  return session;
};

const buildSessionMeta = (session) => ({
  id: String(session._id),
  role: session.role,
  expiresAt: session.expiresAt,
  absoluteExpiresAt: session.absoluteExpiresAt,
  lastActivityAt: session.lastActivityAt,
  idleTimeoutMs: session.role === "admin" ? ADMIN_IDLE_TIMEOUT_MS : null,
  idleWarningMs: session.role === "admin" ? ADMIN_IDLE_WARNING_MS : null
});

module.exports = {
  REFRESH_COOKIE_NAME,
  ACCESS_TOKEN_TTL_SEC,
  RIDER_SLIDING_MS,
  RIDER_ABSOLUTE_MS,
  ADMIN_ABSOLUTE_MS,
  ADMIN_IDLE_TIMEOUT_MS,
  ADMIN_IDLE_WARNING_MS,
  hashToken,
  generateRefreshToken,
  signAccessToken,
  verifyAccessToken,
  getRefreshCookieOptions,
  getClearCookieOptions,
  evaluateSessionValidity,
  createSessionRecord,
  rotateRefreshSession,
  revokeSessionFamily,
  revokeSessionByToken,
  buildSessionMeta
};
