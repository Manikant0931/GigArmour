const express = require("express");
const payoutController = require("../controllers/payoutController");
const { requireAuth, requireAdmin } = require("../middleware/auth");

const router = express.Router();

// Rider: save UPI / bank account for manual admin payouts
router.put("/details", requireAuth, payoutController.updateUpiDetails);

// Admin: record manual payout & mark claim as Paid (no automatic payouts)
router.post("/mark-paid/:claimId", [requireAuth, requireAdmin], payoutController.markClaimPaid);
router.post("/process/:claimId", [requireAuth, requireAdmin], payoutController.markClaimPaid);

// Admin: user listing & role management
router.get("/admin/users", [requireAuth, requireAdmin], payoutController.listUsers);
router.patch("/admin/users/:userId/role", [requireAuth, requireAdmin], payoutController.updateUserRole);

module.exports = router;
