const express = require("express");
const payoutController = require("../controllers/payoutController");
const { requireAuth, requireAdmin } = require("../middleware/auth");

const router = express.Router();

router.put("/details", requireAuth, payoutController.updateUpiDetails);
router.post("/process/:claimId", [requireAuth, requireAdmin], payoutController.processPayout);
router.post("/retry/:payoutId", [requireAuth, requireAdmin], payoutController.retryPayout);
router.get("/admin/users", [requireAuth, requireAdmin], payoutController.listUsers);
router.patch("/admin/users/:userId/role", [requireAuth, requireAdmin], payoutController.updateUserRole);

module.exports = router;
