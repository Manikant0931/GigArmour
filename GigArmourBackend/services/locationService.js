const https = require("node:https");
const axios = require("axios");

const MAPPLS_REV_GEOCODE_URL = "https://search.mappls.com/search/address/rev-geocode";
const NOMINATIM_REV_GEOCODE_URL = "https://nominatim.openstreetmap.org/reverse";
const REQUEST_TIMEOUT_MS = 6000;
const ipv4Agent = new https.Agent({ family: 4 });

const cleanDistrictName = (value) =>
  String(value || "").replace(/\s+district$/i, "").trim();

const parseMapplsResult = (result = {}) => ({
  city:
    String(result.city || "").trim() ||
    cleanDistrictName(result.district) ||
    String(result.subDistrict || "").trim() ||
    String(result.village || "").trim() ||
    "",
  pincode: String(result.pincode || "").trim(),
  area:
    String(result.subLocality || "").trim() ||
    String(result.locality || "").trim() ||
    String(result.street || "").trim() ||
    String(result.poi || "").trim() ||
    "",
  state: String(result.state || "").trim(),
  formattedAddress: String(result.formatted_address || "").trim(),
  provider: "mappls"
});

const parseNominatimResult = (data = {}) => {
  const addr = data?.address || {};
  return {
    city:
      addr.city ||
      addr.town ||
      addr.municipality ||
      addr.village ||
      addr.suburb ||
      addr.city_district ||
      addr.state_district ||
      addr.county ||
      "",
    pincode: addr.postcode || "",
    area: addr.neighbourhood || addr.suburb || addr.road || "",
    state: addr.state || "",
    formattedAddress: data?.display_name || "",
    provider: "nominatim"
  };
};

const reverseGeocodeWithMappls = async (lat, lon, apiKey) => {
  const referer = process.env.MAPPLS_REFERER?.trim();
  const response = await axios.get(MAPPLS_REV_GEOCODE_URL, {
    params: {
      lat: String(lat),
      lng: String(lon),
      access_token: apiKey
    },
    timeout: REQUEST_TIMEOUT_MS,
    httpsAgent: ipv4Agent,
    headers: {
      Accept: "application/json",
      ...(referer ? { Referer: referer } : {})
    }
  });
  const first = response.data?.results?.[0];
  if (!first) {
    throw new Error("Mappls returned no address results");
  }
  return parseMapplsResult(first);
};

const reverseGeocodeWithNominatim = async (lat, lon) => {
  const response = await axios.get(NOMINATIM_REV_GEOCODE_URL, {
    params: {
      format: "jsonv2",
      lat: String(lat),
      lon: String(lon),
      addressdetails: "1",
      zoom: "18",
      "accept-language": "en"
    },
    timeout: REQUEST_TIMEOUT_MS,
    headers: {
      Accept: "application/json",
      "User-Agent": "GigArmour/1.0"
    }
  });
  return parseNominatimResult(response.data);
};

const reverseGeocode = async (lat, lon) => {
  const apiKey = process.env.MAPPLS_API_KEY?.trim();
  if (apiKey) {
    try {
      return await reverseGeocodeWithMappls(lat, lon, apiKey);
    } catch (error) {
      const status = error.response?.status;
      const code = error.response?.data?.error_code;
      const reason = code || status || error.code || "request_failed";
      console.warn(`[LocationService] Mappls reverse geocode failed (${reason}); falling back to Nominatim`);
    }
  }
  return reverseGeocodeWithNominatim(lat, lon);
};

module.exports = {
  reverseGeocode,
  parseMapplsResult,
  parseNominatimResult
};
