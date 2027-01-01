const express = require("express");
const policyController = require("../controllers/policyController");
const { requireAuth, requireAdmin } = require("../middleware/auth");

const router = express.Router();

// Public routes - no authentication needed
router.get("/meta", policyController.getMeta);
router.get("/plans", policyController.getAvailablePlans);
router.post("/estimate-premium", policyController.estimatePremium);

// Protected routes
router.post("/create-order", requireAuth, policyController.createOrder);
router.post("/verify-payment", requireAuth, policyController.verifyPayment);
router.post("/manual-payment", requireAuth, policyController.submitManualPayment);
router.patch("/admin/:policyId/payment-decision", [requireAuth, requireAdmin], policyController.reviewManualPayment);
router.post("/purchase", requireAuth, policyController.purchasePolicy);
router.get("/my-policies", requireAuth, policyController.getMyPolicies);
router.get("/active", requireAuth, policyController.getActivePolicy);
router.get("/active-count", [requireAuth, requireAdmin], policyController.getActivePolicyCount);

module.exports = router;
