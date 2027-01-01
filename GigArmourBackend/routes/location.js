const express = require("express");
const locationController = require("../controllers/locationController");
const { requireClerkSession } = require("../middleware/auth");
const { locationLimiter } = require("../middleware/rateLimiter");

const router = express.Router();

router.get("/reverse", requireClerkSession, locationLimiter, locationController.reverseGeocode);

module.exports = router;
