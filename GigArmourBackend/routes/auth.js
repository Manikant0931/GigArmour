const express = require("express");
const authController = require("../controllers/authController");
const { requireClerkSession } = require("../middleware/auth");

const router = express.Router();

// Clerk-based auth endpoints
router.get("/me", requireClerkSession, authController.me);
router.post("/heartbeat", requireClerkSession, authController.heartbeat);
router.post("/logout", authController.logout);
router.post("/session-event", requireClerkSession, authController.trackSessionEvent);
router.post("/onboarding", requireClerkSession, authController.onboarding);
router.put("/profile", requireClerkSession, authController.updateProfile);
router.get("/risk-profile", requireClerkSession, authController.getRiskProfile);
router.post("/recalculate-risk", requireClerkSession, authController.recalculateRiskProfile);

module.exports = router;
