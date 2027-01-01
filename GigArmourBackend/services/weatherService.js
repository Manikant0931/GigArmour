const axios = require("axios");

const Policy = require("../models/Policy");
const triggerEngine = require("./triggerEngine");
const WeatherSnapshot = require("../models/WeatherSnapshot");
const { getCityByName } = require("../config/cities");

const useMockExternalApis = () =>
  process.env.USE_MOCK_EXTERNAL_APIS === "true" ||
  !process.env.TOMORROW_API_KEY ||
  process.env.NODE_ENV === "test";

const getWeatherSnapshot = async ({ lat, lon }) => {
  return {
    provider: "mock",
    lat,
    lon,
    message: "Integrate Tomorrow.io and OpenWeatherMap here"
  };
};

const getCurrentWeatherByCity = async (city) => {
  const canonical = getCityByName(city);
  if (!canonical) throw new Error("Unsupported city");
  const cached = await WeatherSnapshot.findOne({
    cityId: canonical.cityId,
    expiresAt: { $gt: new Date() }
  }).sort({ createdAt: -1 }).lean();
  if (cached) return {
    rainIntensity: cached.rainIntensity,
    temperature: cached.temperature,
    visibility: cached.visibility,
    particulateMatter25: cached.raw?.particulateMatter25 || 0,
    aqiEPA: cached.raw?.aqiEPA,
    finalAQI: cached.finalAQI,
    dailyRainMm: cached.dailyRainMm || cached.raw?.precipitationAccumulation || 0,
    cached: true
  };
  if (useMockExternalApis()) {
    const hash = [...canonical.name].reduce((n, c) => (n + c.charCodeAt(0)) % 1000, 0);
    const snapshot = {
      rainIntensity: hash % 40,
      temperature: 24 + (hash % 18),
      visibility: 400 + (hash % 5000),
      particulateMatter25: 20 + (hash % 80),
      aqiEPA: 90 + (hash % 180),
      dailyRainMm: hash % 80
    };
    snapshot.finalAQI = snapshot.aqiEPA;
    await WeatherSnapshot.create({
      cityId: canonical.cityId,
      city: canonical.name,
      provider: "mock",
      ...snapshot,
      raw: { particulateMatter25: snapshot.particulateMatter25, aqiEPA: snapshot.aqiEPA },
      expiresAt: new Date(Date.now() + 15 * 60 * 1000)
    });
    return { ...snapshot, cached: false };
  }
  const response = await axios.get("https://api.tomorrow.io/v4/weather/realtime", {
    params: {
      location: `${city} India`,
      fields: "rainIntensity,temperature,visibility,particulateMatter25,aqiEPA,precipitationAccumulation",
      units: "metric",
      apikey: process.env.TOMORROW_API_KEY
    }
  });

  const values = response.data?.data?.values || {};
  const snapshot = {
    rainIntensity: values.rainIntensity || 0,
    temperature: values.temperature || 0,
    visibility: values.visibility || 0,
    particulateMatter25: values.particulateMatter25 || 0,
    aqiEPA: values.aqiEPA,
    finalAQI: values.aqiEPA || 0,
    dailyRainMm: values.precipitationAccumulation || 0
  };
  await WeatherSnapshot.create({
    cityId: canonical.cityId,
    city: canonical.name,
    provider: "tomorrow",
    rainIntensity: snapshot.rainIntensity,
    temperature: snapshot.temperature,
    visibility: snapshot.visibility,
    finalAQI: snapshot.finalAQI,
    dailyRainMm: snapshot.dailyRainMm,
    raw: values,
    expiresAt: new Date(Date.now() + 15 * 60 * 1000)
  });
  return snapshot;
};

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
      dailyRainMm: value,
      temperature: 30,
      visibility: 2000,
      finalAQI: 80
    },
    extreme_heat: {
      rainIntensity: 0,
      dailyRainMm: 0,
      temperature: value,
      visibility: 5000,
      finalAQI: 120
    },
    flood_risk: {
      rainIntensity: 0,
      dailyRainMm: value,
      temperature: 28,
      visibility: 500,
      finalAQI: 90
    },
    low_visibility: {
      rainIntensity: 0,
      dailyRainMm: 0,
      temperature: 25,
      visibility: value,
      finalAQI: 200
    },
    aqi_spike: {
      rainIntensity: 0,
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
  getCurrentWeatherByCity
};
