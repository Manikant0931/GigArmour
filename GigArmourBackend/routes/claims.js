const express = require("express");
const claimsController = require("../controllers/claimsController");
const { requireAuth, requireAdmin } = require("../middleware/auth");

const router = express.Router();

router.get("/my-claims", requireAuth, claimsController.getMyClaims);
router.post("/manual-check", requireAuth, claimsController.manualCheck);
router.post("/:claimId/appeal", requireAuth, claimsController.appealClaim);
router.post("/bulk-approve-funds", [requireAuth, requireAdmin], claimsController.bulkApproveFunds);
router.patch("/:claimId/approve-fund", [requireAuth, requireAdmin], claimsController.adminUpdateClaimStatus);
router.patch("/:claimId/status", [requireAuth, requireAdmin], claimsController.adminUpdateClaimStatus);
router.get("/audit-logs", [requireAuth, requireAdmin], claimsController.getAuditLogs);
router.get("/all", [requireAuth, requireAdmin], claimsController.getAllClaims);
router.get("/:claimId", requireAuth, claimsController.getClaimById);

module.exports = router;
