const locationService = require("../services/locationService");

const locationController = {
  reverseGeocode: async (req, res) => {
    try {
      const { lat, lon } = req.query || {};
      if (
        lat === undefined ||
        lon === undefined ||
        String(lat).trim() === "" ||
        String(lon).trim() === ""
      ) {
        return res.status(400).json({
          message: "Latitude and longitude are required",
          code: "LOCATION_REQUIRED"
        });
      }

      const latNum = Number(lat);
      const lonNum = Number(lon);
      if (
        !Number.isFinite(latNum) ||
        !Number.isFinite(lonNum) ||
        latNum < -90 ||
        latNum > 90 ||
        lonNum < -180 ||
        lonNum > 180
      ) {
        return res.status(400).json({
          message: "Latitude must be between -90 and 90 and longitude between -180 and 180",
          code: "INVALID_LOCATION"
        });
      }

      const result = await locationService.reverseGeocode(latNum, lonNum);
      return res.status(200).json(result);
    } catch (error) {
      console.error("[LocationController] Reverse geocode error:", error.message);
      return res.status(502).json({
        message: "Unable to resolve address for the detected coordinates"
      });
    }
  }
};

module.exports = locationController;
