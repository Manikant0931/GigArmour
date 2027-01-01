const express = require("express");
const payoutController = require("../controllers/payoutController");
const { requireAuth, requireAdmin } = require("../middleware/auth");
const { validate, markPaidSchema } = require("../middleware/validate");

const router = express.Router();

// Rider: save UPI / bank account for manual admin payouts
router.put("/details", requireAuth, payoutController.updateUpiDetails);

// Admin: record manual payout & mark claim as Paid (no automatic payouts)
router.post("/mark-paid/:claimId", [requireAuth, requireAdmin], validate(markPaidSchema), payoutController.markClaimPaid);

module.exports = router;
