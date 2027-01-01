const express = require("express");
const authController = require("../controllers/authController");
const { requireClerkIdentity, requireClerkSession } = require("../middleware/auth");
const { strictLimiter } = require("../middleware/rateLimiter");

const router = express.Router();

// Role-based session lifecycle (15m in-memory Access JWT + HttpOnly rotating refresh cookie)
router.post("/session", strictLimiter, requireClerkIdentity, authController.createSession);
router.post("/refresh", strictLimiter, authController.refreshSession);
router.post("/ping", requireClerkSession, authController.pingSession);
router.post("/heartbeat", requireClerkSession, authController.heartbeat);
router.post("/logout", authController.logout);

// Existing Clerk/App-JWT auth endpoints
router.get("/me", requireClerkSession, authController.me);
router.post("/session-event", requireClerkSession, authController.trackSessionEvent);
router.post("/onboarding", requireClerkSession, authController.onboarding);
router.put("/profile", requireClerkSession, authController.updateProfile);
router.get("/risk-profile", requireClerkSession, authController.getRiskProfile);
router.post("/recalculate-risk", requireClerkSession, authController.recalculateRiskProfile);

module.exports = router;
