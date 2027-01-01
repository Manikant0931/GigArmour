const crypto = require("node:crypto");

const getFingerprintKey = () =>
  process.env.FRAUD_FINGERPRINT_SECRET ||
  process.env.ACCESS_TOKEN_SECRET ||
  "gigarmour-local-fraud-fingerprint";

const hmac = (value) =>
  crypto.createHmac("sha256", getFingerprintKey()).update(String(value)).digest("hex");

const hashClientIp = (ip) => (ip ? hmac(`ip:${ip}`) : null);
const fingerprintUserAgent = (userAgent) =>
  userAgent ? hmac(`user-agent:${userAgent}`) : null;

const fingerprintRequest = (req) => {
  const forwarded = req.headers?.["x-forwarded-for"];
  const ip =
    (typeof forwarded === "string" && forwarded.split(",")[0].trim()) ||
    req.ip ||
    req.socket?.remoteAddress ||
    null;
  const userAgent = req.headers?.["user-agent"] || null;

  return {
    ipHash: hashClientIp(ip),
    deviceFingerprint: fingerprintUserAgent(userAgent)
  };
};

module.exports = { hashClientIp, fingerprintUserAgent, fingerprintRequest };
