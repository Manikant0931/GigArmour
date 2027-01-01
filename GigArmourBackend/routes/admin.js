const express = require("express");
const adminController = require("../controllers/adminController");
const { requireAuth, requireAdmin } = require("../middleware/auth");

const router = express.Router();

router.use(requireAuth, requireAdmin);

router.get("/overview", adminController.getOverview);
router.get("/users", adminController.listUsers);
router.patch("/users/:userId/role", adminController.updateUserRole);
router.get("/users/:userId", adminController.getUserDetail);
router.get("/logins", adminController.listLoginLogs);
router.get("/policies", adminController.listPolicies);

module.exports = router;
