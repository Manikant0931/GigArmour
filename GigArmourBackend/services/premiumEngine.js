const axios = require("axios");

const User = require("../models/User");
const RiskProfile = require("../models/RiskProfile");
const PolicyPlan = require("../models/PolicyPlan");
const { getPlanByKey, getAllPlans, applyMultiplier } = require("../config/policyPlans");

const CITY_RISK_MAP = {
  Mumbai: 0.9,
  Delhi: 0.85,
  Chennai: 0.75,
  Kolkata: 0.8,
  Bengaluru: 0.6,
  Bangalore: 0.6,
  Pune: 0.55,
  Jaipur: 0.65,
  Mathura: 0.55,
  Lucknow: 0.7,
  Kanpur: 0.75,
  Agra: 0.6,
  Meerut: 0.65,
  Kheri: 0.55,
  Lakhimpur: 0.55,
  Noida: 0.7,
  Ghaziabad: 0.7,
  Varanasi: 0.65,
  Allahabad: 0.65,
  Prayagraj: 0.65,
  Hyderabad: 0.65,
  Ahmedabad: 0.6,
  Surat: 0.65,
  Bhopal: 0.55
};

const BASE_WEEKLY_PREMIUM_BY_TIER = {
  low: 20,
  medium: 40,
  high: 70
};

const estimateAqiFromPm25 = (avgPM25) => {
  if (avgPM25 <= 12) {
    return (avgPM25 / 12) * 50;
  }
  if (avgPM25 <= 35.4) {
    return 51 + ((avgPM25 - 12.1) / 23.3) * 49;
  }
  if (avgPM25 <= 55.4) {
    return 101 + ((avgPM25 - 35.5) / 19.9) * 49;
  }
  if (avgPM25 <= 150.4) {
    return 151 + ((avgPM25 - 55.5) / 94.9) * 49;
  }
  return 201 + ((avgPM25 - 150.5) / 149.4) * 99;
};

const fetchRealtimeMetrics = async (location) => {
  const response = await axios.get("https://api.tomorrow.io/v4/weather/realtime", {
    params: {
      location,
      fields: "rainIntensity,temperature,visibility,particulateMatter25",
      units: "metric",
      apikey: process.env.TOMORROW_API_KEY
    }
  });

  return response.data?.data?.values || {};
};

const getCityRiskFactor = (city) => {
  return CITY_RISK_MAP[city] ?? CITY_RISK_MAP[city?.trim()] ?? 0.5;
};

const getRiskTierFromScore = (score) => {
  if (score <= 35) return "low";
  if (score <= 65) return "medium";
  return "high";
};

const getBaseWeeklyPremium = (riskTier) => {
  return BASE_WEEKLY_PREMIUM_BY_TIER[riskTier] || BASE_WEEKLY_PREMIUM_BY_TIER.medium;
};

/**
 * Calculate a structured, itemized premium quote for a rider's RiskProfile + plan.
 *
 * @param {Object} riskProfile - The rider's RiskProfile document
 * @param {string} planKey - The plan key ('bronze' | 'silver' | 'diamond')
 * @returns {Object} Itemized quote object
 */
const calculatePremiumQuote = async (riskProfile, planKey) => {
  const plan = getPlanByKey(planKey);
  if (!plan) {
    throw new Error(`Invalid plan key: ${planKey}`);
  }

  const baseWeeklyPremium = getBaseWeeklyPremium(riskProfile.riskTier);
  const cityRiskFactor = riskProfile.locationRiskFactor ?? getCityRiskFactor(riskProfile.city);
  const planMultiplier = plan.premiumMultiplier;

  // Weather adjustment factor: gracefully defaults to 1.0 if weather API fails
  let weatherAdjustmentFactor = 1.0;
  try {
    const locationParam =
      riskProfile.city
        ? `${riskProfile.city} India`
        : null;
    if (locationParam) {
      const weatherValues = await fetchRealtimeMetrics(locationParam);
      const rainIntensity = weatherValues.rainIntensity || 0;
      const pm25 = weatherValues.particulateMatter25 || 0;
      const finalAQI = estimateAqiFromPm25(pm25);

      const weatherRisk = Math.min((rainIntensity * 3) / 100, 1) * 0.25;
      const aqiRisk = Math.min(finalAQI / 500, 1) * 0.25;
      weatherAdjustmentFactor = 1 + weatherRisk + aqiRisk;
      weatherAdjustmentFactor = Math.min(Math.max(weatherAdjustmentFactor, 1.0), 1.5);
    }
  } catch (error) {
    console.error("[PremiumEngine] Weather adjustment failed, defaulting to 1.0:", error.message);
    weatherAdjustmentFactor = 1.0;
  }

  // Activity adjustment factor based on daily deliveries & work hours
  // More deliveries / longer hours = slightly higher risk (more exposure)
  let activityAdjustmentFactor = 1.0;
  const deliveries = riskProfile.averageDailyDeliveries ?? 0;
  const workHours = riskProfile.workHoursPerDay ?? 0;
  if (deliveries > 12 || workHours > 10) {
    activityAdjustmentFactor = 1.1;
  } else if (deliveries > 8 || workHours > 8) {
    activityAdjustmentFactor = 1.05;
  }

  const finalWeeklyPremium = Math.round(
    baseWeeklyPremium * cityRiskFactor * planMultiplier * weatherAdjustmentFactor * activityAdjustmentFactor
  );

  const coverageDetails = {};
  let maxSingleEventPayout = 0;
  let maxWeeklyPayout = 0;

  for (const [triggerKey, trigger] of Object.entries(plan.coverageDetails)) {
    const payout = applyMultiplier(trigger.payout, plan.payoutMultiplier);
    coverageDetails[triggerKey] = {
      threshold: trigger.threshold,
      unit: trigger.unit,
      operator: trigger.operator,
      payout,
      label: trigger.label
    };
    maxSingleEventPayout = Math.max(maxSingleEventPayout, payout);
    maxWeeklyPayout += payout;
  }

  return {
    plan: planKey,
    currency: "INR",
    baseWeeklyPremium,
    cityRiskFactor,
    weatherAdjustmentFactor: Math.round(weatherAdjustmentFactor * 100) / 100,
    activityAdjustmentFactor: Math.round(activityAdjustmentFactor * 100) / 100,
    planMultiplier,
    finalWeeklyPremium,
    maxSingleEventPayout,
    maxWeeklyPayout,
    coverageDetails
  };
};

/**
 * Calculate and persist a risk profile for a user.
 *
 * @param {string} userId - The user's MongoDB ObjectId
 * @returns {Object} The saved RiskProfile document
 */
const calculateRiskProfile = async (userId) => {
  console.log("[PremiumEngine] Starting for userId:", userId);
  const user = await User.findById(userId);
  if (!user) {
    throw new Error("User not found");
  }

  if (!user.city) {
    throw new Error("City is required to calculate risk profile");
  }

  const cityRiskFactor = getCityRiskFactor(user.city);

  let weatherRisk = 0;
  let aqiRisk = 0;
  let riskScore = Math.round(cityRiskFactor * 100);

  try {
    const locationParam =
      user.location?.lat && user.location?.lon
        ? `${user.location.lat},${user.location.lon}`
        : `${user.city} India`;
    const weatherValues = await fetchRealtimeMetrics(locationParam);
    console.log("[PremiumEngine] Tomorrow.io response:", JSON.stringify(weatherValues, null, 2));

    const rainIntensity = weatherValues.rainIntensity || 0;
    const pm25 = weatherValues.particulateMatter25 || 0;
    const finalAQI = estimateAqiFromPm25(pm25);

    weatherRisk = Math.min((rainIntensity * 3) / 100, 1) * 40;
    aqiRisk = Math.min(finalAQI / 500, 1) * 30;

    const locationRisk = cityRiskFactor * 30;
    riskScore = Math.round(weatherRisk + aqiRisk + locationRisk);
    riskScore = Math.max(
      riskScore,
      Math.round(cityRiskFactor * 100 * 0.3)
    );
  } catch (error) {
    console.error("Tomorrow.io risk profile error:", error.message);
  }

  const riskTier = getRiskTierFromScore(riskScore);
  const weeklyPremium = getBaseWeeklyPremium(riskTier);

  const riskProfile = await RiskProfile.findOneAndUpdate(
    { userId: user._id },
    {
      $set: {
        userId: user._id,
        city: user.city,
        riskScore,
        riskTier,
        locationRiskFactor: cityRiskFactor,
        historicalWeatherRisk: weatherRisk,
        weeklyPremium,
        lastCalculatedAt: new Date()
      },
      $setOnInsert: {
        createdAt: new Date()
      }
    },
    { returnDocument: "after", upsert: true, setDefaultsOnInsert: true }
  );

  console.log(
    "[PremiumEngine] Calculated riskScore:",
    riskScore,
    "tier:",
    riskTier,
    "premium:",
    weeklyPremium
  );

  return riskProfile;
};

const recalculateAll = async () => {
  const users = await User.find({ role: "rider" });
  const results = [];

  for (const user of users) {
    const profile = await calculateRiskProfile(user._id);
    results.push(profile);
  }

  return results;
};

module.exports = {
  calculatePremiumQuote,
  calculateRiskProfile,
  recalculateAll,
  estimateAqiFromPm25,
  getCityRiskFactor,
  getRiskTierFromScore,
  getPlanByKey,
  getBaseWeeklyPremium,
  CITY_RISK_MAP,
  BASE_WEEKLY_PREMIUM_BY_TIER
};
