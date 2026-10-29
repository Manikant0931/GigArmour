const { getAuth } = require("@clerk/express");
const User = require("../models/User");

const requireClerkSession = (req, res, next) => {
  const { userId } = getAuth(req);

  if (!userId) {
    return res.status(401).json({ error: "Authentication required" });
  }

  req.clerkId = userId;
  return next();
};

const requireAuth = async (req, res, next) => {
  const { userId } = getAuth(req);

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

    if (!user.isOnboarded && user.role !== "admin") {
      return res.status(403).json({
        error: "Complete rider onboarding first",
        code: "ONBOARDING_REQUIRED"
      });
    }

    req.clerkId = userId;
    req.user = user;
    return next();
  } catch (error) {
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
  requireClerkSession,
  requireAuth,
  requireAdmin
};
