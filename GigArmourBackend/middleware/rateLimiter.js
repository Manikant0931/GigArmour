const rateLimit = require("express-rate-limit");
const { ipKeyGenerator } = require("express-rate-limit");

const windowMs = 15 * 60 * 1000;

const createLimiter = (limit, keyGenerator) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    ...(keyGenerator ? { keyGenerator } : {}),
    handler: (_req, res) =>
      res.status(429).json({ message: "Too many requests. Please try again later." })
  });

const strictLimiter = createLimiter(15, (req) => {
  const ip = req.ip || req.socket?.remoteAddress || "127.0.0.1";
  return `${ipKeyGenerator(ip)}:${req.baseUrl}${req.path}`;
});
const triggerLimiter = createLimiter(10, (req) => {
  const userId = req.user?._id || req.user?.id;
  const ip = req.ip || req.socket?.remoteAddress || "127.0.0.1";
  return userId ? `user:${userId}` : ipKeyGenerator(ip);
});
const locationLimiter = createLimiter(30, (req) => {
  const userId = req.user?._id || req.user?.id || req.clerkId;
  const ip = req.ip || req.socket?.remoteAddress || "127.0.0.1";
  return userId ? `loc:${userId}` : `loc:${ipKeyGenerator(ip)}`;
});
const generalLimiter = createLimiter(120);

module.exports = { strictLimiter, triggerLimiter, locationLimiter, generalLimiter };
