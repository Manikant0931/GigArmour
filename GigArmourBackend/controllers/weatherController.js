const crypto = require("crypto");
const weatherService = require("../services/weatherService");
const triggerEngine = require("../services/triggerEngine");
const Policy = require("../models/Policy");
const { logAdminAction } = require("../services/auditLogService");
const { CITIES, getCityByName, formatUnsupportedCityMessage } = require("../config/cities");

const weatherController = {
  getWeatherSnapshot: async (req, res) => {
    return res.status(200).json({ message: "Weather endpoint ready" });
  },
  getCurrentWeather: async (req, res) => {
    try {
      const { city } = req.params;
      const snapshot = await weatherService.getCurrentWeatherByCity(city);
      return res.status(200).json({ snapshot });
    } catch (error) {
      if (error.message.startsWith("Live weather is not configured.")) {
        return res.status(503).json({ message: error.message });
      }
      console.error("[WeatherController] Current weather lookup failed:", error.message);
      return res.status(502).json({ message: "Live weather provider is unavailable" });
    }
  },
  cronCheck: async (req, res) => {
    const secret = process.env.CRON_SECRET;
    if (!secret) {
      return res.status(503).json({ message: "Weather cron is not configured" });
    }

    const expected = Buffer.from(`Bearer ${secret}`);
    const supplied = Buffer.from(
      typeof req.headers.authorization === "string" ? req.headers.authorization : ""
    );
    const expectedDigest = crypto.createHash("sha256").update(expected).digest();
    const suppliedDigest = crypto.createHash("sha256").update(supplied).digest();
    if (!crypto.timingSafeEqual(expectedDigest, suppliedDigest)) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    try {
      const claims = await triggerEngine.checkTriggersForAll();
      return res.status(200).json({ message: "Weather trigger check completed", claimsCreated: claims.length });
    } catch (error) {
      console.error("[WeatherController] Cron trigger check failed:", error.message);
      return res.status(500).json({ message: "Weather trigger check failed" });
    }
  },
  simulateWeather: async (req, res) => {
    try {
      if (!req.user || req.user.role !== "admin") {
        return res.status(403).json({ message: "Admin access required" });
      }

      const { city, condition, value } = req.body || {};
      const cleanCity = String(city || "").trim();
      if (!cleanCity) {
        return res.status(400).json({
          message: "City is required for weather simulation",
          example: { city: "Mumbai", condition: "heavy_rain", value: 120 }
        });
      }
      const canonicalCity = getCityByName(cleanCity);
      if (!canonicalCity) {
        return res.status(400).json({
          message: formatUnsupportedCityMessage(cleanCity),
          code: "CITY_NOT_SUPPORTED"
        });
      }
      if (!condition || !String(condition).trim()) {
        return res.status(400).json({
          message: "Condition is required for weather simulation",
          example: { city: canonicalCity.name, condition: "heavy_rain", value: 120 }
        });
      }
      if (value === undefined || value === null || String(value).trim() === "" || !Number.isFinite(Number(value))) {
        return res.status(400).json({
          message: "A numeric trigger value is required for weather simulation",
          example: { city: canonicalCity.name, condition, value: 120 }
        });
      }

      const summary = await weatherService.simulateWeatherEvent(canonicalCity.name, condition, Number(value));
      
      // FIX #4: Return detailed response with diagnostics
      const response = {
        message: "Weather simulation completed",
        simulation: {
          city,
          condition,
          value,
          timestamp: new Date().toISOString()
        },
        results: {
          policiesScanned: summary.usersChecked,
          claimsCreated: summary.claimsCreated,
          claimStatuses: {
            pendingApproval: summary.pendingApproval || 0,
            underReview: summary.underReview || 0
          }
        }
      };

      // Add diagnostics if no claims created
      if (summary.claimsCreated === 0 && summary.warning) {
        response.diagnostics = {
          warning: summary.warning,
          nextSteps: [
            `1. Verify user exists with city "${city}"`,
            `2. Check that user has purchased an active policy`,
            `3. Confirm policy hasn't expired (weekEndDate > today)`,
            `4. Ensure city name spelling matches exactly (case-insensitive)`
          ]
        };
      }

      // Include claimed users if any
      if (summary.claimedUsers && summary.claimedUsers.length > 0) {
        response.results.claimedUsers = summary.claimedUsers;
      }

      // Audit log for trigger simulation
      await logAdminAction({
        req,
        action: "TRIGGER_SIMULATION",
        targetType: "weather",
        targetId: city,
        previousState: null,
        newState: { city, condition, value: Number(value) },
        note: `Simulated ${condition} with value ${value} in ${city}`,
        metadata: {
          claimsCreated: summary.claimsCreated,
          pendingApproval: summary.pendingApproval || 0,
          underReview: summary.underReview || 0
        }
      });

      return res.status(200).json(response);
    } catch (error) {
      console.error(`[WeatherController] ❌ Simulation error: ${error.message}`);
      return res.status(500).json({ 
        message: "Simulation failed",
        error: error.message
      });
    }
  },
  getActivePolicyCities: async (req, res) => {
    try {
      // Allow any authenticated user to see active cities (not admin-only)
      if (!req.user?.id) {
        return res.status(401).json({ message: "Unauthorized" });
      }

      const today = new Date();
      const policies = await Policy.find({
        status: "active",
        paymentStatus: "paid",
        $or: [
          { razorpayPaymentId: { $exists: true, $nin: [null, ""] } },
          { paymentMethod: "manual_upi", manualUtr: { $exists: true, $nin: [null, ""] } }
        ],
        weekEndDate: { $gt: today }
      }).populate("userId", "city email");

      const citySet = new Set();
      const cityUserCount = {};
      
      for (const policy of policies) {
        const city = policy.userId?.city;
        if (city) {
          citySet.add(city);
          cityUserCount[city] = (cityUserCount[city] || 0) + 1;
        }
      }

      const cities = CITIES
        .map((city) => ({
          name: city.name,
          cityId: city.cityId,
          state: city.state,
          coordinates: city.coordinates,
          geofenceRadiusKm: city.geofenceRadiusKm,
          riskTier: city.riskTier,
          weeklyPremiumInr: city.weeklyPremiumInr,
          isActive: citySet.has(city.name),
          activePolicies: cityUserCount[city.name] || 0
        }))
        .sort((a, b) => {
          // Sort active cities first, then alphabetically
          if (a.isActive !== b.isActive) return b.isActive - a.isActive;
          return a.name.localeCompare(b.name);
        });

      return res.status(200).json({ 
        cities,
        summary: {
          totalCities: cities.length,
          activeCities: cities.filter(c => c.isActive).length,
          totalActivePolicies: Array.from(citySet).reduce((sum, city) => sum + (cityUserCount[city] || 0), 0)
        }
      });
    } catch (error) {
      console.error("[WeatherController] Error fetching active cities:", error);
      return res.status(500).json({ message: "Unable to fetch active cities" });
    }
  }
};

module.exports = weatherController;
