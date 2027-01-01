const express = require("express");
const policyController = require("../controllers/policyController");
const { requireAuth, requireAdmin } = require("../middleware/auth");
const { strictLimiter } = require("../middleware/rateLimiter");
const { validate, createOrderSchema, manualPaymentSchema } = require("../middleware/validate");

const router = express.Router();

// Public routes - no authentication needed
router.get("/meta", policyController.getMeta);
router.get("/plans", policyController.getAvailablePlans);
router.post("/estimate-premium", policyController.estimatePremium);

// Protected routes
router.post("/create-order", strictLimiter, requireAuth, validate(createOrderSchema), policyController.createOrder);
router.post("/verify-payment", requireAuth, policyController.verifyPayment);
router.post("/manual-payment", strictLimiter, requireAuth, validate(manualPaymentSchema), policyController.submitManualPayment);
router.patch("/admin/:policyId/payment-decision", [requireAuth, requireAdmin], policyController.reviewManualPayment);
router.get("/my-policies", requireAuth, policyController.getMyPolicies);
router.get("/active", requireAuth, policyController.getActivePolicy);
router.get("/active-count", [requireAuth, requireAdmin], policyController.getActivePolicyCount);

module.exports = router;
