const Claim = require("../models/Claim");
const Policy = require("../models/Policy");
const User = require("../models/User");
const {
  LAYER_CAPS,
  NETWORK_THRESHOLDS,
  BEHAVIORAL_THRESHOLDS,
  PAYOUT_RULES,
  getBandForScore
} = require("../config/fraudConfig");

/* ------------------------------------------------------------------ */
/* Haversine distance (km) between two lat/lon points                 */
/* ------------------------------------------------------------------ */
const haversineKm = (lat1, lon1, lat2, lon2) => {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
};

/* ------------------------------------------------------------------ */
/* Layer 1 — GPS & Location Integrity (max 35 pts)                    */
/* ------------------------------------------------------------------ */
const evaluateGpsLayer = async (claim, user) => {
  const signals = [];
  let score = 0;

  const { lat, lon } = user.location || {};
  if (!lat || !lon) {
    signals.push({
      code: "MISSING_RIDER_COORDINATES",
      layer: "gps",
      severity: "high",
      points: 20,
      detail: "Rider has no registered GPS coordinates"
    });
    score += 20;
  } else {
    // Distance from rider's registered city centroid (proxy: user location)
    // If claim was created via simulator, flag as simulated metadata
    const triggerSource = claim.triggerSource || "automated";
    if (triggerSource === "admin_simulator") {
      signals.push({
        code: "SIMULATOR_TRIGGER_METADATA",
        layer: "gps",
        severity: "medium",
        points: 10,
        detail: "Claim originated from admin simulator, not live GPS"
      });
      score += 10;
    }
  }

  // Impossible coordinate jump: if user recently updated location
  const recentLocationUpdate = user.locationUpdatedAt;
  if (recentLocationUpdate && lat && lon) {
    const updateAgeMs = Date.now() - new Date(recentLocationUpdate).getTime();
    if (updateAgeMs < 60 * 60 * 1000) {
      // Less than 1 hour since location change — verify distance is plausible
      signals.push({
        code: "RECENT_LOCATION_UPDATE",
        layer: "gps",
        severity: "low",
        points: 5,
        detail: "Rider location updated within last hour"
      });
      score += 5;
    }
  }

  return { score: Math.min(score, LAYER_CAPS.gps), signals };
};

/* ------------------------------------------------------------------ */
/* Layer 2 — Behavioral Anomaly (max 35 pts)                          */
/* ------------------------------------------------------------------ */
const evaluateBehavioralLayer = async (claim, user) => {
  const signals = [];
  let score = 0;
  const now = new Date();

  // Account age: very new accounts filing claims
  if (user.createdAt) {
    const accountAgeMs = now.getTime() - new Date(user.createdAt).getTime();
    const accountAgeHours = accountAgeMs / (1000 * 60 * 60);
    if (accountAgeHours < BEHAVIORAL_THRESHOLDS.NEW_ACCOUNT_HOURS) {
      signals.push({
        code: "NEW_ACCOUNT_CLAIM",
        layer: "behavioral",
        severity: "high",
        points: 15,
        detail: `Account only ${Math.round(accountAgeHours)}h old`
      });
      score += 15;
    }
  }

  // Policy age: purchased within minutes of a manual trigger check
  const policy = await Policy.findOne({ userId: user._id, status: "active" });
  if (policy) {
    const policyAgeMs = now.getTime() - new Date(policy.createdAt).getTime();
    const policyAgeMinutes = policyAgeMs / (1000 * 60);
    if (policyAgeMinutes < NETWORK_THRESHOLDS.POLICY_AGE_MINUTES) {
      signals.push({
        code: "RECENT_POLICY_PURCHASE",
        layer: "behavioral",
        severity: "medium",
        points: 10,
        detail: `Policy purchased ${Math.round(policyAgeMinutes)}m ago`
      });
      score += 10;
    }
  }

  // High claim frequency in past 7 days
  const last7Days = new Date(now);
  last7Days.setDate(last7Days.getDate() - 7);
  const recentClaimsCount = await Claim.countDocuments({
    userId: user._id,
    createdAt: { $gte: last7Days, $lte: now },
    _id: { $ne: claim._id }
  });
  if (recentClaimsCount > 3) {
    signals.push({
      code: "HIGH_CLAIM_FREQUENCY_7D",
      layer: "behavioral",
      severity: "high",
      points: 10,
      detail: `${recentClaimsCount} claims in past 7 days`
    });
    score += 10;
  }

  // Prior rejected claim history
  const rejectedClaims = await Claim.countDocuments({
    userId: user._id,
    status: "rejected",
    _id: { $ne: claim._id }
  });
  if (rejectedClaims > 0) {
    signals.push({
      code: "PRIOR_REJECTED_CLAIM",
      layer: "behavioral",
      severity: "medium",
      points: 5,
      detail: `${rejectedClaims} prior rejected claim(s)`
    });
    score += 5;
  }

  return { score: Math.min(score, LAYER_CAPS.behavioral), signals };
};

/* ------------------------------------------------------------------ */
/* Layer 3 — Network Graph & Velocity (max 30 pts)                    */
/* ------------------------------------------------------------------ */
const evaluateNetworkLayer = async (claim, user) => {
  const signals = [];
  let score = 0;
  const now = new Date();

  // Velocity: claims in last 5-minute window across all users
  const fiveMinAgo = new Date(now);
  fiveMinAgo.setMinutes(fiveMinAgo.getMinutes() - 5);
  const claimsInWindow = await Claim.countDocuments({
    createdAt: { $gte: fiveMinAgo, $lte: now }
  });

  if (claimsInWindow > NETWORK_THRESHOLDS.COORDINATED_ATTACK_CLAIMS) {
    signals.push({
      code: "COORDINATED_ATTACK_SUSPECTED",
      layer: "network",
      severity: "high",
      points: 25,
      detail: `${claimsInWindow} claims in 5-minute window`
    });
    score += 25;
  } else if (claimsInWindow > NETWORK_THRESHOLDS.VELOCITY_SPIKE_CLAIMS) {
    signals.push({
      code: "VELOCITY_SPIKE",
      layer: "network",
      severity: "medium",
      points: 15,
      detail: `${claimsInWindow} claims in 5-minute window`
    });
    score += 15;
  }

  // Registration burst: newly created accounts in same pincode within 1 hour
  const burstWindowStart = new Date(now);
  burstWindowStart.setHours(burstWindowStart.getHours() - NETWORK_THRESHOLDS.REGISTRATION_BURST_HOURS);
  const burstAccounts = await User.countDocuments({
    pincode: user.pincode,
    createdAt: { $gte: burstWindowStart, $lte: now },
    role: "rider",
    _id: { $ne: user._id }
  });
  if (burstAccounts >= NETWORK_THRESHOLDS.REGISTRATION_BURST_COUNT) {
    signals.push({
      code: "REGISTRATION_BURST_SAME_PINCODE",
      layer: "network",
      severity: "high",
      points: 15,
      detail: `${burstAccounts} new accounts in ${user.pincode} within 1h`
    });
    score += 15;
  }

  return { score: Math.min(score, LAYER_CAPS.network), signals };
};

/* ------------------------------------------------------------------ */
/* Layer 4 — Admin Manual Review (scored externally, no auto points)  */
/* ------------------------------------------------------------------ */
/* Layer 4 does not auto-add points; it is the human override path.   */
const evaluateCrossCheckLayer = async (claim, user) => {
  const signals = [];
  let score = 0;
  const upiId = user.upiId?.trim().toLowerCase();
  if (upiId) {
    const sharedUsers = await User.countDocuments({
      upiId: { $regex: `^${upiId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options:"i" },
      _id: { $ne: user._id }
    });
    if (sharedUsers > 0) {
      signals.push({
        code:"SHARED_UPI_IDENTIFIER",
        layer:"cross_check",
        severity:"high",
        points:20,
        detail:`UPI ID is shared by ${sharedUsers} other account(s)`
      });
      score += 20;
    }
  }
  if (user.lastLoginIp) {
    const sharedIpUsers = await User.countDocuments({
      lastLoginIp: user.lastLoginIp,
      _id: { $ne: user._id }
    });
    if (sharedIpUsers > 0) {
      signals.push({
        code:"SHARED_LOGIN_IP",
        layer:"cross_check",
        severity:"medium",
        points:10,
        detail:`Login IP is shared by ${sharedIpUsers} other account(s)`
      });
      score += 10;
    }
  }
  if (process.env.USE_MOCK_EXTERNAL_APIS === "true") {
    signals.push({
      code:"MOCK_WEATHER_CROSS_CHECK",
      layer:"cross_check",
      severity:"low",
      points:0,
      detail:"Third-party values are simulated; live corroboration unavailable"
    });
  }
  return { score:Math.min(score, LAYER_CAPS.crossCheck), signals };
};
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Main entry point                                                   */
/* ------------------------------------------------------------------ */
const evaluateClaimFraud = async (claim, user, context = {}) => {
  const now = new Date();

  // Run all three automated layers
  const [gpsResult, behavioralResult, networkResult, crossCheckResult] = await Promise.all([
    evaluateGpsLayer(claim, user),
    evaluateBehavioralLayer(claim, user),
    evaluateNetworkLayer(claim, user),
    evaluateCrossCheckLayer(claim, user)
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

  const rawScore =
    layerScores.gps +
    layerScores.behavioral +
    layerScores.network +
    layerScores.crossCheck;
  const fraudRiskScore = Math.min(100, Math.max(0, Math.round(rawScore)));
  const bandKey = getBandForScore(fraudRiskScore);
  const payoutRule = PAYOUT_RULES[bandKey];

  // Build human-readable fraud flags
  const fraudFlags = allSignals.map((s) => s.code);
  const riskBreakdown = allSignals.map((signal) => ({
    ruleName: signal.code,
    layer: signal.layer,
    weight: signal.points,
    explanation: signal.detail
  }));

  const totalAmount = claim.claimAmount || claim.payoutAmount || 0;

  // Persist to claim document
  claim.fraudRiskScore = fraudRiskScore;
  claim.riskScore = fraudRiskScore; // backwards-compat alias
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
    ...(bandKey === "moderate" ? {
      instantAmount: Math.round(totalAmount * 0.7),
      pendingAmount: Math.round(totalAmount * 0.3),
      pendingForHours: 24,
      pendingReleaseAt: new Date(now.getTime() + 24 * 60 * 60 * 1000)
    } : {})
  };

  // Append status history entry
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
  LAYER_CAPS,
  NETWORK_THRESHOLDS,
  BEHAVIORAL_THRESHOLDS,
  PAYOUT_RULES,
  getBandForScore
};
