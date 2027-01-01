const express = require("express");
const payoutController = require("../controllers/payoutController");
const { requireAuth, requireAdmin } = require("../middleware/auth");
const { validate, markPaidSchema } = require("../middleware/validate");

const router = express.Router();

router.put("/details", requireAuth, payoutController.updateUpiDetails);

router.post("/mark-paid/:claimId", [requireAuth, requireAdmin], validate(markPaidSchema), payoutController.markClaimPaid);

module.exports = router;
