const Claim = require("../models/Claim");
const Policy = require("../models/Policy");
const User = require("../models/User");
const { isLocationInsideCity } = require("../config/cities");
const {
  LAYER_CAPS,
  NETWORK_THRESHOLDS,
  BEHAVIORAL_THRESHOLDS,
  PAYOUT_RULES,
  getBandForScore
} = require("../config/fraudConfig");

const LAYER = {
  gps: "layer1_gps",
  behavioral: "layer2_behavioral",
  network: "layer3_network",
  crosscheck: "layer4_crosscheck"
};

const haversineKm = (lat1, lon1, lat2, lon2) => {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const deltaLat = toRad(lat2 - lat1);
  const deltaLon = toRad(lon2 - lon1);
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(deltaLon / 2) ** 2;
  return 2 * earthRadiusKm * Math.asin(Math.sqrt(a));
};

const getCoordinates = (location) => {
  const latValue = location?.lat;
  const lngValue = location?.lng ?? location?.lon;
  if (
    latValue == null ||
    lngValue == null ||
    (typeof latValue === "string" && !latValue.trim()) ||
    (typeof lngValue === "string" && !lngValue.trim())
  ) {
    return null;
  }
  const lat = Number(latValue);
  const lng = Number(lngValue);
  return Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
    ? { lat, lng }
    : null;
};

const rounded = (value) => Number(value.toFixed(1));
const addSignal = (signals, layer, code, points, summary, severity = "medium", linkedAccountCount) => {
  signals.push({
    code,
    layer,
    severity,
    points,
    summary,
    ...(linkedAccountCount ? { linkedAccountCount } : {})
  });
};

const evaluateGpsLayer = async (claim, user, context = {}) => {
  const signals = [];
  let score = 0;
  const current =
    context.currentCoordinates == null
      ? getCoordinates(user.location)
      : getCoordinates(context.currentCoordinates);
  const previous = getCoordinates(user.lastKnownLocation);

  if (!current) {
    addSignal(signals, LAYER.gps, "MISSING_OR_INVALID_COORDINATES", 15, "Coordinates missing or invalid", "high");
    score += 15;
  } else {
    if (previous && user.lastKnownLocation?.updatedAt) {
      const elapsedHours =
        (Date.now() - new Date(user.lastKnownLocation.updatedAt).getTime()) / (60 * 60 * 1000);
      if (elapsedHours > 0) {
        const distanceKm = haversineKm(previous.lat, previous.lng, current.lat, current.lng);
        const speedKmh = distanceKm / elapsedHours;
        if (distanceKm > 5 && speedKmh > 120) {
          addSignal(
            signals,
            LAYER.gps,
            "IMPOSSIBLE_TRAVEL_VELOCITY",
            20,
            `Teleport: ${rounded(distanceKm)} km, ${rounded(speedKmh)} km/h`,
            "high"
          );
          score += 20;
        }
      }
    }

    if (user.city && !isLocationInsideCity(user.city, current.lat, current.lng)) {
      addSignal(
        signals,
        LAYER.gps,
        "OUTSIDE_SUBSCRIBED_CITY_GEOFENCE",
        15,
        "Outside subscribed city geofence",
        "high"
      );
      score += 15;
    }
  }

  const gpsMetadata = context.gpsMetadata || claim.gpsMetadata || {};
  if (
    claim.triggerSource === "admin_simulator" ||
    gpsMetadata.isMock === true ||
    gpsMetadata.source === "simulator"
  ) {
    addSignal(signals, LAYER.gps, "SIMULATOR_OR_MOCK_GPS", 10, "Mock GPS metadata detected");
    score += 10;
  }

  return { score: Math.min(score, LAYER_CAPS.layer1_gps), signals };
};

const evaluateBehavioralLayer = async (claim, user) => {
  const signals = [];
  let score = 0;
  const now = new Date();

  if (user.createdAt) {
    const accountAgeHours = (now.getTime() - new Date(user.createdAt).getTime()) / 3_600_000;
    if (accountAgeHours < BEHAVIORAL_THRESHOLDS.NEW_ACCOUNT_HOURS) {
      addSignal(
        signals,
        LAYER.behavioral,
        "NEW_ACCOUNT_CLAIM",
        15,
        `Account age ${Math.max(0, Math.round(accountAgeHours))}h at claim`,
        "high"
      );
      score += 15;
    }
  }

  const policy = await Policy.findOne({ userId: user._id, status: "active" });
  if (policy) {
    const policyAgeMinutes = (now.getTime() - new Date(policy.createdAt).getTime()) / 60_000;
    if (policyAgeMinutes < NETWORK_THRESHOLDS.POLICY_AGE_MINUTES) {
      addSignal(
        signals,
        LAYER.behavioral,
        "RECENT_POLICY_PURCHASE",
        10,
        `Policy purchased ${Math.max(0, Math.round(policyAgeMinutes))}m before claim`
      );
      score += 10;
    }
  }

  const last7Days = new Date(now);
  last7Days.setDate(last7Days.getDate() - 7);
  const recentClaimsCount = await Claim.countDocuments({
    userId: user._id,
    createdAt: { $gte: last7Days, $lte: now },
    _id: { $ne: claim._id }
  });
  if (recentClaimsCount > 3) {
    addSignal(
      signals,
      LAYER.behavioral,
      "HIGH_CLAIM_FREQUENCY_7D",
      10,
      `Claims ${recentClaimsCount} in past 7 days`,
      "high"
    );
    score += 10;
  }

  const rejectedClaims = await Claim.countDocuments({
    userId: user._id,
    status: "rejected",
    _id: { $ne: claim._id }
  });
  if (rejectedClaims > 0) {
    addSignal(
      signals,
      LAYER.behavioral,
      "PRIOR_REJECTED_CLAIM",
      5,
      `Previously rejected claims: ${rejectedClaims}`
    );
    score += 5;
  }

  return { score: Math.min(score, LAYER_CAPS.layer2_behavioral), signals };
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const evaluateNetworkLayer = async (claim, user) => {
  const signals = [];
  let score = 0;
  const now = new Date();
  const fiveMinAgo = new Date(now.getTime() - 5 * 60_000);
  const claimsInWindow = await Claim.countDocuments({
    createdAt: { $gte: fiveMinAgo, $lte: now }
  });

  if (claimsInWindow > NETWORK_THRESHOLDS.COORDINATED_ATTACK_CLAIMS) {
    addSignal(
      signals,
      LAYER.network,
      "COORDINATED_ATTACK_SUSPECTED",
      25,
      `Claims ${claimsInWindow} in 5 minutes`,
      "high"
    );
    score += 25;
  } else if (claimsInWindow > NETWORK_THRESHOLDS.VELOCITY_SPIKE_CLAIMS) {
    addSignal(
      signals,
      LAYER.network,
      "VELOCITY_SPIKE",
      15,
      `Claims ${claimsInWindow} in 5 minutes`
    );
    score += 15;
  }

  if (user.pincode) {
    const burstWindowStart = new Date(
      now.getTime() - NETWORK_THRESHOLDS.REGISTRATION_BURST_HOURS * 60 * 60_000
    );
    const burstAccounts = await User.countDocuments({
      pincode: user.pincode,
      createdAt: { $gte: burstWindowStart, $lte: now },
      role: "rider",
      _id: { $ne: user._id }
    });
    if (burstAccounts >= NETWORK_THRESHOLDS.REGISTRATION_BURST_COUNT) {
      addSignal(
        signals,
        LAYER.network,
        "REGISTRATION_BURST_SAME_PINCODE",
        15,
        `Pincode burst: ${burstAccounts} accounts`,
        "high"
      );
      score += 15;
    }
  }

  const upiId = user.upiId?.trim();
  if (upiId) {
    const otherAccounts = await User.countDocuments({
      role: "rider",
      upiId: { $regex: `^${escapeRegex(upiId)}$`, $options: "i" },
      _id: { $ne: user._id }
    });
    const linkedAccountCount = otherAccounts + 1;
    if (linkedAccountCount >= 2) {
      addSignal(
        signals,
        LAYER.network,
        "SHARED_UPI_IDENTIFIER",
        15,
        `Shared UPI (${linkedAccountCount} accounts)`,
        "high",
        linkedAccountCount
      );
      score += 15;
    }
  }

  const ipHash = claim.ipHash || user.lastIpHash;
  const deviceFingerprint = claim.deviceFingerprint || user.deviceFingerprint;
  const identifiers = [
    ...(ipHash ? [{ ipHash }] : []),
    ...(deviceFingerprint ? [{ deviceFingerprint }] : [])
  ];
  if (identifiers.length > 0) {
    const fifteenMinAgo = new Date(now.getTime() - 15 * 60_000);
    const recentAccountIds = await Claim.distinct("userId", {
      createdAt: { $gte: fifteenMinAgo, $lte: now },
      $or: identifiers
    });
    const accounts = new Set((recentAccountIds || []).filter(Boolean).map(String));
    if (claim.userId || user._id) accounts.add(String(claim.userId || user._id));
    const linkedAccountCount = accounts.size;
    if (linkedAccountCount >= 3) {
      addSignal(
        signals,
        LAYER.network,
        "SHARED_IP_OR_DEVICE_RING",
        15,
        `Shared IP/device (${linkedAccountCount} accounts)`,
        "high",
        linkedAccountCount
      );
      score += 15;
    }
  }

  return { score: Math.min(score, LAYER_CAPS.layer3_network), signals };
};

const secondaryValueForClaim = (claim, weather) => {
  if (!weather) return null;
  switch (claim.triggerType) {
    case "heavy_rain":
      return Number(weather.precipitationIntensity ?? (weather.rainIntensity || 0) * 3);
    case "extreme_heat":
      return Number(weather.temperature);
    case "flood_risk":
      return Number(weather.dailyRainMm);
    case "low_visibility":
      return Number(weather.visibility);
    case "aqi_spike":
      return Number(weather.finalAQI ?? weather.aqiEPA ?? weather.aqi);
    default:
      return null;
  }
};

const hasSecondaryWeatherDivergence = (claim, secondaryWeatherSnapshot) => {
  if (!secondaryWeatherSnapshot || !Number.isFinite(Number(claim.threshold))) return false;
  const primaryValue = Number(claim.triggerValue);
  const secondaryValue = secondaryValueForClaim(claim, secondaryWeatherSnapshot);
  if (!Number.isFinite(primaryValue) || !Number.isFinite(secondaryValue)) return false;

  if (claim.triggerType === "low_visibility") {
    return primaryValue < claim.threshold && secondaryValue > claim.threshold * 1.5;
  }
  return primaryValue > claim.threshold && secondaryValue < claim.threshold * 0.5;
};

const evaluateCrossCheckLayer = async (claim, user, context = {}) => {
  const signals = [];
  let score = 0;
  if (
    hasSecondaryWeatherDivergence(
      claim,
      context.secondaryWeatherSnapshot || context.primaryWeatherSnapshot?.secondaryWeatherSnapshot
    )
  ) {
    addSignal(
      signals,
      LAYER.crosscheck,
      "SECONDARY_WEATHER_DIVERGENCE",
      15,
      "Secondary weather source divergence",
      "high"
    );
    score += 15;
  }
  return { score: Math.min(score, LAYER_CAPS.layer4_crosscheck), signals };
};

const evaluateClaimFraud = async (claim, user, context = {}) => {
  const now = new Date();
  const [gpsResult, behavioralResult, networkResult, crossCheckResult] = await Promise.all([
    evaluateGpsLayer(claim, user, context),
    evaluateBehavioralLayer(claim, user),
    evaluateNetworkLayer(claim, user),
    evaluateCrossCheckLayer(claim, user, context)
  ]);
  const layerScores = {
    gps: gpsResult.score,
    behavioral: behavioralResult.score,
    network: networkResult.score,
    crossCheck: crossCheckResult.score
  };
  const allSignals = [
    ...gpsResult.signals,
    ...behavioralResult.signals,
    ...networkResult.signals,
    ...crossCheckResult.signals
  ];
  const rawScore = Object.values(layerScores).reduce((total, layerScore) => total + layerScore, 0);
  const fraudRiskScore = Math.min(100, Math.max(0, Math.round(rawScore)));
  const bandKey = getBandForScore(fraudRiskScore);
  const payoutRule = PAYOUT_RULES[bandKey];
  const fraudFlags = allSignals.map((signal) => signal.code);
  const riskBreakdown = allSignals.map((signal) => ({
    layer: signal.layer,
    code: signal.code,
    points: signal.points,
    summary: signal.summary,
    ...(signal.linkedAccountCount ? { linkedAccountCount: signal.linkedAccountCount } : {})
  }));
  const totalAmount = claim.claimAmount || claim.payoutAmount || 0;

  claim.fraudRiskScore = fraudRiskScore;
  claim.riskScore = fraudRiskScore;
  claim.fraudFlags = fraudFlags;
  claim.fraudAssessment = {
    layerScores,
    signals: allSignals,
    evaluatedAt: now
  };
  claim.riskBreakdown = riskBreakdown;
  claim.status = payoutRule.status;
  claim.reviewDueAt =
    bandKey === "under_review" ? new Date(now.getTime() + 48 * 60 * 60 * 1000) : null;
  claim.fraudRecommendation = payoutRule.recommendation;
  claim.paymentStatus = "awaiting_approval";
  claim.payoutBreakdown = {
    totalAmount,
    paidAmount: 0,
    ...(bandKey === "moderate"
      ? {
          instantAmount: Math.round(totalAmount * 0.7),
          pendingAmount: Math.round(totalAmount * 0.3),
          pendingForHours: 24,
          pendingReleaseAt: new Date(now.getTime() + 24 * 60 * 60 * 1000)
        }
      : {})
  };
  claim.statusHistory = claim.statusHistory || [];
  claim.statusHistory.push({
    status: payoutRule.status,
    actorRole: "system",
    actorId: user._id,
    title: "Automated fraud evaluation completed",
    note: `Score ${fraudRiskScore}/100 → ${payoutRule.description}`,
    timestamp: now
  });

  try {
    await claim.save();
  } catch (saveError) {
    console.error("[FraudDetectionService] Failed to save claim:", saveError.message);
    throw saveError;
  }

  return {
    riskScore: fraudRiskScore,
    band: bandKey,
    decision: payoutRule.status,
    layerScores,
    signals: allSignals,
    payoutBreakdown: claim.payoutBreakdown,
    flags: fraudFlags
  };
};

module.exports = {
  evaluateClaimFraud,
  calculateFraudRiskScore: evaluateClaimFraud,
  evaluateGpsLayer,
  evaluateBehavioralLayer,
  evaluateNetworkLayer,
  evaluateCrossCheckLayer,
  hasSecondaryWeatherDivergence,
  haversineKm,
  LAYER_CAPS,
  NETWORK_THRESHOLDS,
  BEHAVIORAL_THRESHOLDS,
  PAYOUT_RULES,
  getBandForScore
};
