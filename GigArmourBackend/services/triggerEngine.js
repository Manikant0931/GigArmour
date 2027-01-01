const Claim = require("../models/Claim");
const Policy = require("../models/Policy");
const RiskProfile = require("../models/RiskProfile");
const User = require("../models/User");
const fraudDetectionService = require("../services/fraudDetectionService");
const { estimateAqiFromPm25 } = require("./premiumEngine");
const { getCityByName } = require("../config/cities");

const fetchRealtimeWeather = async (location) => {
  const weatherService = require("./weatherService");
  if (typeof location === "string" && location.includes(",")) {
    const [lat, lon] = location.split(",").map(Number);
    return weatherService.getWeatherForLocation({ lat, lon });
  }
  const city = String(location || "").replace(/ India$/, "");
  return weatherService.getWeatherForLocation({ city });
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
      ipHash: options.ipHash || user.lastIpHash || null,
      deviceFingerprint: options.deviceFingerprint || user.deviceFingerprint || null,
      weatherSnapshot: {
        provider: weatherSnapshot.provider || "unknown",
        source: weatherSnapshot.source || weatherSnapshot.provider || "unknown",
        rainIntensity: weatherSnapshot.rainIntensity || 0,
        precipitationIntensity:
          weatherSnapshot.precipitationIntensity ?? (weatherSnapshot.rainIntensity || 0) * 3,
        dailyRainMm,
        temperature,
        visibility,
        finalAQI,
        secondaryWeatherSnapshot: weatherSnapshot.secondaryWeatherSnapshot || null
      },
      status: "pending_approval",
      riskScore,
      fraudFlags: []
    });

    const fraudResult = await fraudDetectionService.calculateFraudRiskScore(claim, user, {
      currentCoordinates: options.currentCoordinates,
      gpsMetadata: options.gpsMetadata,
      primaryWeatherSnapshot: weatherSnapshot,
      secondaryWeatherSnapshot: weatherSnapshot.secondaryWeatherSnapshot
    });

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

  const currentCoordinates =
    Number.isFinite(coords?.lat) && Number.isFinite(coords?.lon)
      ? { lat: coords.lat, lon: coords.lon }
      : Number.isFinite(user.location?.lat) && Number.isFinite(user.location?.lon)
        ? { lat: user.location.lat, lon: user.location.lon }
        : null;
  const weatherService = require("./weatherService");
  const values = await weatherService.getWeatherForLocation({
    city: user.city,
    ...(currentCoordinates || {})
  });
  const rainIntensity = values.rainIntensity || 0;
  const temperature = values.temperature || 0;
  const visibility = values.visibility || 0;
  const pm25 = values.particulateMatter25 || 0;
  const aqiEPA = values.aqiEPA;
  const computedAQI = estimateAqiFromPm25(pm25);
  const finalAQI = aqiEPA ?? computedAQI;

  const result = await evaluateTriggers(
    userId,
    {
      provider: values.provider,
      source: values.source,
      rainIntensity,
      precipitationIntensity:
        values.precipitationIntensity ?? rainIntensity * 3,
      dailyRainMm: values.dailyRainMm,
      temperature,
      visibility,
      finalAQI,
      secondaryWeatherSnapshot: values.secondaryWeatherSnapshot || null
    },
    {
      ...options,
      currentCoordinates,
      ipHash: options.ipHash || user.lastIpHash,
      deviceFingerprint: options.deviceFingerprint || user.deviceFingerprint
    }
  );

  if (Number.isFinite(coords?.lat) && Number.isFinite(coords?.lon)) {
    const updatedAt = new Date();
    await User.findByIdAndUpdate(userId, {
      $set: {
        location: { lat: coords.lat, lon: coords.lon },
        locationUpdatedAt: updatedAt,
        lastKnownLocation: { lat: coords.lat, lng: coords.lon, updatedAt }
      }
    });
  }

  return {
    triggered: result.claims.length > 0,
    claims: result.claims,
    weatherSnapshot: {
      rainIntensity,
      precipitationIntensity: values.precipitationIntensity ?? rainIntensity * 3,
      dailyRainMm: values.dailyRainMm,
      temperature,
      visibility,
      finalAQI,
      source: values.source,
      provider: values.provider,
      secondaryWeatherSnapshot: values.secondaryWeatherSnapshot || null,
      lat: currentCoordinates?.lat ?? null,
      lon: currentCoordinates?.lon ?? null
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
      provider: snapshot.provider,
      source: snapshot.source,
      rainIntensity: snapshot.rainIntensity || 0,
      precipitationIntensity:
        snapshot.precipitationIntensity ?? (snapshot.rainIntensity || 0) * 3,
      dailyRainMm: snapshot.dailyRainMm || 0,
      temperature: snapshot.temperature || 0,
      visibility: snapshot.visibility || 0,
      finalAQI: snapshot.finalAQI ?? snapshot.aqiEPA ?? 0,
      secondaryWeatherSnapshot: snapshot.secondaryWeatherSnapshot || null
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
  evaluateTriggers,
  fetchRealtimeWeather
};
