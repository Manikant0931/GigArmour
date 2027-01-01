const express = require("express");
const weatherController = require("../controllers/weatherController");
const { requireAuth, requireAdmin } = require("../middleware/auth");

const router = express.Router();

router.get("/snapshot", requireAuth, weatherController.getWeatherSnapshot);
router.get("/cron-check", weatherController.cronCheck);
router.post("/cron-check", weatherController.cronCheck);
router.get("/current/:city", weatherController.getCurrentWeather);
router.get("/active-cities", requireAuth, weatherController.getActivePolicyCities);
router.post("/simulate", [requireAuth, requireAdmin], weatherController.simulateWeather);

module.exports = router;
