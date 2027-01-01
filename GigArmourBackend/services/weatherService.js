const axios = require("axios");

const Policy = require("../models/Policy");
const triggerEngine = require("./triggerEngine");
const WeatherSnapshot = require("../models/WeatherSnapshot");
const { getCityByName } = require("../config/cities");
const { getMockWeather } = require("../utils/mockWeather");

const requestTimeoutMs = 5000;
const useMockExternalApis = () =>
  process.env.USE_MOCK_EXTERNAL_APIS === "true" || process.env.NODE_ENV === "test";

const normalizeSnapshot = (values, provider, source = provider) => {
  const rainIntensity = Number(values.rainIntensity) || 0;
  const precipitationIntensity =
    values.precipitationIntensity != null
      ? Number(values.precipitationIntensity) || 0
      : rainIntensity * 3;
  const aqi = Number(values.finalAQI ?? values.aqiEPA ?? values.aqi) || 0;

  return {
    provider,
    source,
    rainIntensity: precipitationIntensity / 3,
    precipitationIntensity,
    dailyRainMm: Number(values.dailyRainMm ?? values.precipitationAccumulation) || 0,
    temperature: Number(values.temperature) || 0,
    visibility: Number(values.visibility) || 0,
    particulateMatter25: Number(values.particulateMatter25) || 0,
    particulateMatter10: Number(values.particulateMatter10) || 0,
    aqi,
    aqiEPA: aqi,
    finalAQI: aqi
  };
};

const resolveLocation = (location = {}) => {
  const city = getCityByName(location.city);
  const lat = Number(location.lat ?? city?.coordinates.lat);
  const lon = Number(location.lon ?? location.lng ?? city?.coordinates.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new Error("Weather lookup requires valid city coordinates");
  }
  return { city, lat, lon };
};

const fetchTomorrowSnapshot = async (location) => {
  const { city, lat, lon } = resolveLocation(location);
  const response = await axios.get("https://api.tomorrow.io/v4/weather/realtime", {
    timeout: requestTimeoutMs,
    params: {
      location: `${lat},${lon}`,
      fields: "rainIntensity,temperature,visibility,particulateMatter25,aqiEPA,precipitationAccumulation",
      units: "metric",
      apikey: process.env.TOMORROW_API_KEY
    }
  });
  const values = response.data?.data?.values || {};
  const snapshot = normalizeSnapshot({
    ...values,
    visibility: (Number(values.visibility) || 0) * 1000,
    precipitationIntensity: (Number(values.rainIntensity) || 0) * 3
  }, "tomorrow");
  snapshot.dailyRainMm =
    Number(values.precipitationAccumulation) || snapshot.rainIntensity * 24;
  snapshot.city = city?.name || location.city;
  snapshot.lat = lat;
  snapshot.lon = lon;
  return snapshot;
};

const openWeatherAqiToComparable = (index) => {
  const scale = [0, 50, 100, 150, 200, 300];
  return scale[Math.max(0, Math.min(5, Math.round(Number(index) || 0)))];
};

const fetchOpenWeatherMapSnapshot = async (location) => {
  if (!process.env.OPENWEATHER_API_KEY) {
    throw new Error("OPENWEATHER_API_KEY is required for OpenWeatherMap");
  }
  const { city, lat, lon } = resolveLocation(location);
  const params = { lat, lon, appid: process.env.OPENWEATHER_API_KEY };
  const [weatherResponse, pollutionResponse] = await Promise.all([
    axios.get("https://api.openweathermap.org/data/2.5/weather", {
      timeout: requestTimeoutMs,
      params: { ...params, units: "metric" }
    }),
    axios.get("https://api.openweathermap.org/data/2.5/air_pollution", {
      timeout: requestTimeoutMs,
      params
    })
  ]);
  const weather = weatherResponse.data || {};
  const air = pollutionResponse.data?.list?.[0] || {};
  const rain = weather.rain || {};
  const precipitationIntensity =
    Number(rain["3h"]) || (Number(rain["1h"]) ? Number(rain["1h"]) * 3 : 0);
  const aqi = openWeatherAqiToComparable(air.main?.aqi);
  const snapshot = normalizeSnapshot({
    rainIntensity: precipitationIntensity / 3,
    precipitationIntensity,
    dailyRainMm: precipitationIntensity * 8,
    temperature: weather.main?.temp,
    visibility: weather.visibility,
    particulateMatter25: air.components?.pm2_5,
    particulateMatter10: air.components?.pm10,
    aqi
  }, "openweathermap");
  snapshot.city = city?.name || location.city;
  snapshot.lat = lat;
  snapshot.lon = lon;
  return snapshot;
};

const getProviderSnapshot = async (location) => {
  if (useMockExternalApis()) {
    const cityName = location.city || resolveLocation(location).city?.name;
    const primary = normalizeSnapshot(getMockWeather(cityName), "mock");
    const secondary = normalizeSnapshot(getMockWeather(cityName), "openweathermap_mock");
    return { ...primary, secondaryWeatherSnapshot: secondary };
  }

  if (!process.env.TOMORROW_API_KEY && !process.env.OPENWEATHER_API_KEY) {
    throw new Error(
      "Live weather is not configured. Set TOMORROW_API_KEY or OPENWEATHER_API_KEY."
    );
  }

  if (process.env.TOMORROW_API_KEY) {
    try {
      const primary = await fetchTomorrowSnapshot(location);
      if (process.env.OPENWEATHER_API_KEY) {
        try {
          primary.secondaryWeatherSnapshot = await fetchOpenWeatherMapSnapshot(location);
        } catch (error) {
          console.warn("[WeatherService] OpenWeatherMap cross-check unavailable:", error.message);
        }
      }
      return primary;
    } catch (tomorrowError) {
      if (!process.env.OPENWEATHER_API_KEY) throw tomorrowError;
      console.warn("[WeatherService] Tomorrow.io failed; using OpenWeatherMap:", tomorrowError.message);
    }
  }

  const fallback = await fetchOpenWeatherMapSnapshot(location);
  fallback.source = "openweathermap_fallback";
  return fallback;
};

const getWeatherSnapshot = async ({ lat, lon, city } = {}) =>
  getProviderSnapshot({ lat, lon, city });

const toStoredSnapshot = (snapshot) => ({
  provider: snapshot.provider,
  source: snapshot.source,
  rainIntensity: snapshot.rainIntensity,
  precipitationIntensity: snapshot.precipitationIntensity,
  dailyRainMm: snapshot.dailyRainMm,
  temperature: snapshot.temperature,
  visibility: snapshot.visibility,
  finalAQI: snapshot.finalAQI,
  raw: {
    particulateMatter25: snapshot.particulateMatter25,
    particulateMatter10: snapshot.particulateMatter10,
    aqiEPA: snapshot.aqiEPA,
    visibilityMeters: snapshot.visibility,
    secondaryWeatherSnapshot: snapshot.secondaryWeatherSnapshot || null
  },
  expiresAt: new Date(Date.now() + 15 * 60 * 1000)
});

const getCurrentWeatherByCity = async (city) => {
  const canonical = getCityByName(city);
  if (!canonical) throw new Error("Unsupported city");
  const cached = await WeatherSnapshot.findOne({
    cityId: canonical.cityId,
    expiresAt: { $gt: new Date() }
  }).sort({ createdAt: -1 }).lean();
  if (cached && (cached.provider !== "mock" || useMockExternalApis())) {
    const aqi = cached.finalAQI || cached.raw?.aqiEPA || 0;
    return {
      provider: cached.provider,
      source: cached.source || cached.provider,
      rainIntensity: cached.rainIntensity,
      precipitationIntensity:
        cached.precipitationIntensity ?? cached.rainIntensity * 3,
      temperature: cached.temperature,
      visibility: cached.raw?.visibilityMeters ?? cached.visibility,
      particulateMatter25: cached.raw?.particulateMatter25 || 0,
      particulateMatter10: cached.raw?.particulateMatter10 || 0,
      aqi,
      aqiEPA: aqi,
      finalAQI: aqi,
      dailyRainMm: cached.dailyRainMm || 0,
      secondaryWeatherSnapshot: cached.raw?.secondaryWeatherSnapshot || null,
      cached: true
    };
  }

  const snapshot = await getProviderSnapshot({
    city: canonical.name,
    lat: canonical.coordinates.lat,
    lon: canonical.coordinates.lng
  });
  await WeatherSnapshot.create({
    cityId: canonical.cityId,
    city: canonical.name,
    ...toStoredSnapshot(snapshot)
  });
  return { ...snapshot, cached: false };
};

const getWeatherForLocation = (location) => getProviderSnapshot(location);

const simulateWeatherEvent = async (city, condition, value) => {
  const today = new Date();
  const allowedConditions = [
    "heavy_rain",
    "extreme_heat",
    "flood_risk",
    "low_visibility",
    "aqi_spike"
  ];

  if (!allowedConditions.includes(condition)) {
    throw new Error("Unsupported condition");
  }

  const policies = await Policy.find({
    status: "active",
    paymentStatus: "paid",
    $or: [
      { razorpayPaymentId: { $exists: true, $nin: [null, ""] } },
      { paymentMethod: "manual_upi", manualUtr: { $exists: true, $nin: [null, ""] } }
    ],
    weekEndDate: { $gt: today }
  }).populate("userId");

  const targetPolicies = policies.filter((policy) => {
    const userCity = policy.userId?.city?.trim().toLowerCase();
    const targetCity = city.trim().toLowerCase();
    return policy.userId && userCity === targetCity;
  });

  const mockWeather = {
    heavy_rain: {
      rainIntensity: value / 3,
      precipitationIntensity: value,
      dailyRainMm: value,
      temperature: 30,
      visibility: 2000,
      finalAQI: 80
    },
    extreme_heat: {
      rainIntensity: 0,
      precipitationIntensity: 0,
      dailyRainMm: 0,
      temperature: value,
      visibility: 5000,
      finalAQI: 120
    },
    flood_risk: {
      rainIntensity: 0,
      precipitationIntensity: 0,
      dailyRainMm: value,
      temperature: 28,
      visibility: 500,
      finalAQI: 90
    },
    low_visibility: {
      rainIntensity: 0,
      precipitationIntensity: 0,
      dailyRainMm: 0,
      temperature: 25,
      visibility: value,
      finalAQI: 200
    },
    aqi_spike: {
      rainIntensity: 0,
      precipitationIntensity: 0,
      dailyRainMm: 0,
      temperature: 32,
      visibility: 3000,
      finalAQI: value
    }
  };

  const weatherSnapshot = mockWeather[condition];
  let pendingApproval = 0;
  let underReview = 0;
  let claimsCreated = 0;
  const claimedUsers = [];

  if (targetPolicies.length === 0) {
    console.warn(`[WeatherService] ⚠️  WARNING: No active policies found in city "${city}". Check if:
      1. Users have purchased active policies
      2. Policies haven't expired (weekEndDate > today)
      3. User city matches exactly (case-insensitive)
    `);
    return {
      city,
      condition,
      value,
      usersChecked: 0,
      claimsCreated: 0,
      pendingApproval: 0,
      underReview: 0,
      warning: `No active policies found in city: ${city}`
    };
  }

  for (const policy of targetPolicies) {
    try {
      const result = await triggerEngine.evaluateTriggers(
        policy.userId._id,
        weatherSnapshot,
        { triggerSource: "admin_simulator" }
      );
      claimsCreated += result.claims.length;
      pendingApproval += (result.pendingApproval || 0) + (result.mediumRisk || 0);
      underReview += result.underReview || 0;

      if (result.claims.length > 0) {
        claimedUsers.push({
          userId: policy.userId._id,
          email: policy.userId.email,
          claimsCreated: result.claims.length,
          triggered: result.triggered
        });
      }
    } catch (error) {
      console.error(`[WeatherService] ❌ Error for user ${policy.userId._id}: ${error.message}`);
    }
  }

  return {
    city,
    condition,
    value,
    usersChecked: targetPolicies.length,
    claimsCreated,
    pendingApproval,
    underReview,
    claimedUsers
  };
};

module.exports = {
  getWeatherSnapshot,
  simulateWeatherEvent,
  getCurrentWeatherByCity,
  getWeatherForLocation,
  fetchTomorrowSnapshot,
  fetchOpenWeatherMapSnapshot,
  openWeatherAqiToComparable
};
