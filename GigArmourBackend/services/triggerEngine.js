const axios = require("axios");

const Claim = require("../models/Claim");
const Policy = require("../models/Policy");
const RiskProfile = require("../models/RiskProfile");
const User = require("../models/User");
const fraudDetectionService = require("../services/fraudDetectionService");
const { estimateAqiFromPm25 } = require("./premiumEngine");
const { getCityByName } = require("../config/cities");

const fetchRealtimeWeather = async (location) => {
  if (process.env.USE_MOCK_EXTERNAL_APIS === "true" || process.env.NODE_ENV === "test" || !process.env.TOMORROW_API_KEY) {
    const cityName = String(location).replace(/ India$/, "");
    const hash = [...cityName].reduce((n, c) => (n + c.charCodeAt(0)) % 1000, 0);
    return {
      rainIntensity: hash % 25,
      temperature: 24 + (hash % 18),
      // Match Tomorrow.io metric units (km) so downstream *1000 yields meters
      visibility: (1000 + (hash % 4000)) / 1000,
      particulateMatter25: 20 + (hash % 80),
      aqiEPA: 90 + (hash % 180)
    };
  }
  const response = await axios.get("https://api.tomorrow.io/v4/weather/realtime", {
    params: {
      location,
      fields:
        "rainIntensity,temperature,visibility,particulateMatter25,aqiEPA,precipitationProbability",
      units: "metric",
      apikey: process.env.TOMORROW_API_KEY
    }
  });

  return response.data?.data?.values || {};
};

const evaluateTriggers = async (userId, weatherSnapshot, options = {}) => {
  const triggerSource = ["automated", "manual_check", "admin_simulator"].includes(options.triggerSource)
    ? options.triggerSource
    : "automated";
  const user = await User.findById(userId);
  if (!user) {
    console.warn(`[TriggerEngine] User ${userId} not found`);
    return { claims: [], pendingApproval: 0, underReview: 0, triggered: [] };
  }

  const today = new Date();
  const activePolicy = await Policy.findOne({
    userId: user._id,
    status: "active",
    paymentStatus: "paid",
    $or: [
      { razorpayPaymentId: { $exists: true, $nin: [null, ""] } },
      { paymentMethod: "manual_upi", manualUtr: { $exists: true, $nin: [null, ""] } }
    ],
    weekEndDate: { $gt: today }
  });

  if (!activePolicy) {
    console.warn(`[TriggerEngine] ❌ No active policy found for user ${user.email}`);
    console.warn(`[TriggerEngine]    Check: status="active" AND weekEndDate > ${today.toISOString()}`);
    return { claims: [], pendingApproval: 0, underReview: 0, triggered: [] };
  }

  const rainIntensity = weatherSnapshot.rainIntensity || 0;
  const dailyRainMm =
    weatherSnapshot.dailyRainMm != null ? weatherSnapshot.dailyRainMm : rainIntensity * 24;
  const temperature = weatherSnapshot.temperature || 0;
  const visibility = weatherSnapshot.visibility || 0;
  const finalAQI = weatherSnapshot.finalAQI || 0;

  const triggers = [
    {
      type: "heavy_rain",
      value: rainIntensity * 3,
      threshold: activePolicy.coverageDetails?.heavy_rain?.threshold || 100,
      payout: activePolicy.coverageDetails?.heavy_rain?.payout || 0
    },
    {
      type: "extreme_heat",
      value: temperature,
      threshold: activePolicy.coverageDetails?.extreme_heat?.threshold || 45,
      payout: activePolicy.coverageDetails?.extreme_heat?.payout || 0
    },
    {
      type: "flood_risk",
      value: dailyRainMm,
      threshold: activePolicy.coverageDetails?.flood_risk?.threshold || 200,
      payout: activePolicy.coverageDetails?.flood_risk?.payout || 0
    },
    {
      type: "low_visibility",
      value: visibility,
      threshold: activePolicy.coverageDetails?.low_visibility?.threshold || 200,
      payout: activePolicy.coverageDetails?.low_visibility?.payout || 0,
      condition: "below"
    },
    {
      type: "aqi_spike",
      value: finalAQI,
      threshold: activePolicy.coverageDetails?.aqi_spike?.threshold || 400,
      payout: activePolicy.coverageDetails?.aqi_spike?.payout || 0
    }
  ];

  const riskProfile = await RiskProfile.findOne({ userId: user._id });
  const riskScore = riskProfile?.riskScore ?? 0;

  const graceCutoff = new Date();
  graceCutoff.setHours(graceCutoff.getHours() - 6);
  const city = getCityByName(user.city);
  const eventBucket = Math.floor(Date.now() / (6 * 60 * 60 * 1000));

  const createdClaims = [];
  const triggeredTypes = [];
  let pendingApproval = 0;
  let mediumRisk = 0;
  let underReview = 0;

  for (const entry of triggers) {
    const fired = entry.condition === "below" ? entry.value < entry.threshold : entry.value > entry.threshold;
    
    if (!fired) {
      continue;
    }

    const triggerEventId = `${city?.cityId || "unknown"}:${entry.type}:${eventBucket}`;
    const existingClaim = await Claim.findOne({
      $or: [
        { triggerEventId },
        {
          userId: user._id,
          triggerType: entry.type,
          createdAt: { $gte: graceCutoff }
        }
      ],
      riderId: user._id
    }).catch(() => Claim.findOne({
      triggerEventId,
      userId: user._id,
      triggerType: entry.type
    }));

    if (existingClaim) {
      continue;
    }

    const claim = await Claim.create({
      userId: user._id,
      riderId: user._id,
      policyId: activePolicy._id,
      cityId: city?.cityId || null,
      triggerEventId,
      disruptionDetectedAt: new Date(),
      graceExpiresAt: new Date(Date.now() + 6 * 60 * 60 * 1000),
      triggerType: entry.type,
      triggerSource,
      triggerValue: entry.value,
      threshold: entry.threshold,
      claimAmount: entry.payout,
      payoutAmount: entry.payout,
      status: "pending_approval",
      riskScore,
      fraudFlags: []
    });

    const fraudResult = await fraudDetectionService.calculateFraudRiskScore(claim, user);

    if (fraudResult.band === "auto_approved") {
      pendingApproval += 1;
    } else if (fraudResult.band === "moderate") {
      mediumRisk += 1;
    } else {
      underReview += 1;
    }

    createdClaims.push(claim);
    triggeredTypes.push(entry.type);
  }

  return {
    claims: createdClaims,
    pendingApproval,
    mediumRisk,
    underReview,
    triggered: triggeredTypes
  };
};

const checkTriggersForUser = async (userId, coords, options = {}) => {
  const user = await User.findById(userId);
  if (!user) {
    return { triggered: false, claims: [], weatherSnapshot: null };
  }

  const locationParam =
    coords?.lat && coords?.lon
      ? `${coords.lat},${coords.lon}`
      : user.location?.lat && user.location?.lon
        ? `${user.location.lat},${user.location.lon}`
        : `${user.city} India`;

  const values = await fetchRealtimeWeather(locationParam);
  const rainIntensity = values.rainIntensity || 0;
  const temperature = values.temperature || 0;
  // Tomorrow.io returns visibility in kilometers (metric); policy thresholds are in meters
  const visibility = Math.round((values.visibility || 0) * 1000);
  const pm25 = values.particulateMatter25 || 0;
  const aqiEPA = values.aqiEPA;
  const computedAQI = estimateAqiFromPm25(pm25);
  const finalAQI = aqiEPA ?? computedAQI;

  const result = await evaluateTriggers(
    userId,
    {
      rainIntensity,
      temperature,
      visibility,
      finalAQI
    },
    options
  );

  return {
    triggered: result.claims.length > 0,
    claims: result.claims,
    weatherSnapshot: {
      rainIntensity,
      temperature,
      visibility,
      finalAQI,
      lat: coords?.lat ?? user.location?.lat ?? null,
      lon: coords?.lon ?? user.location?.lon ?? null
    }
  };
};

const checkTriggersForAll = async () => {
  const today = new Date();
  const policies = await Policy.find({
    status: "active",
    paymentStatus: "paid",
    $or: [
      { razorpayPaymentId: { $exists: true, $nin: [null, ""] } },
      { paymentMethod: "manual_upi", manualUtr: { $exists: true, $nin: [null, ""] } }
    ],
    weekEndDate: { $gt: today }
  }).populate("userId");

  const policiesByCity = new Map();
  for (const policy of policies) {
    const cityName = policy.userId?.city;
    if (!cityName) continue;
    const cityPolicies = policiesByCity.get(cityName) || new Map();
    cityPolicies.set(String(policy.userId._id), policy);
    policiesByCity.set(cityName, cityPolicies);
  }

  const weatherService = require("./weatherService");
  const claims = [];
  for (const [cityName, cityPolicies] of policiesByCity) {
    const snapshot = await weatherService.getCurrentWeatherByCity(cityName);
    const weatherSnapshot = {
      rainIntensity: snapshot.rainIntensity || 0,
      dailyRainMm: snapshot.dailyRainMm || 0,
      temperature: snapshot.temperature || 0,
      visibility: Math.round((snapshot.visibility || 0) * 1000),
      finalAQI: snapshot.finalAQI ?? snapshot.aqiEPA ?? 0
    };

    for (const policy of cityPolicies.values()) {
      const result = await evaluateTriggers(
        policy.userId._id,
        weatherSnapshot,
        { triggerSource: "automated" }
      );
      claims.push(...result.claims);
    }
  }

  return claims;
};

module.exports = {
  checkTriggersForUser,
  checkTriggersForAll,
  evaluateTriggers
};
