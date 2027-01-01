/**
 * Canonical fraud detection configuration — Single source of truth.
 *
 * Defines score bands and manual fund approval recommendations.
 */

// Score band boundaries (inclusive lower, exclusive upper except top band)
const FRAUD_BANDS = {
  LOW: { min: 0, max: 30 },
  MODERATE: { min: 31, max: 60 },
  HIGH: { min: 61, max: 100 }
};

// Manual approval recommendations per band
const PAYOUT_RULES = {
  auto_approved: {
    status: "pending_approval",
    recommendation: "fast_track_approve",
    description: "Low risk — awaiting manual admin fund approval"
  },
  moderate: {
    status: "provisional",
    recommendation: "review_carefully",
    description: "Medium risk — 70% provisional payout plus 30% held for 24h verification"
  },
  under_review: {
    status: "held",
    recommendation: "high_risk_hold",
    description: "High risk — held for manual admin review"
  }
};

// Layer scoring caps (deterministic, independently testable)
const LAYER_CAPS = {
  layer1_gps: 30,
  layer2_behavioral: 25,
  layer3_network: 25,
  layer4_crosscheck: 20
};

const FRAUD_LAYERS = [
  {
    key: "layer1_gps",
    label: "GPS Integrity",
    description: "Impossible travel, city geofence, and mock GPS checks."
  },
  {
    key: "layer2_behavioral",
    label: "Behavior",
    description: "Account age, policy timing, and claim history."
  },
  {
    key: "layer3_network",
    label: "Network Graph",
    description: "Shared UPI, device rings, and claim velocity."
  },
  {
    key: "layer4_crosscheck",
    label: "Cross-Check",
    description: "Independent weather provider corroboration."
  }
];

// Network graph thresholds
const NETWORK_THRESHOLDS = {
  COORDINATED_ATTACK_CLAIMS: 50,  // >50 claims in 5-min window = coordinated
  VELOCITY_SPIKE_CLAIMS: 20,      // >20 claims in 5-min window = velocity spike
  REGISTRATION_BURST_HOURS: 1,    // burst detection window (hours)
  REGISTRATION_BURST_COUNT: 10,   // >10 new accounts in pincode within burst window
  POLICY_AGE_MINUTES: 60          // policy purchased within N minutes of trigger = suspicious
};

// Behavioral thresholds
const BEHAVIORAL_THRESHOLDS = {
  NEW_ACCOUNT_HOURS: 48,          // account < 48h old filing claim = suspicious
  HIGH_CLAIM_FREQUENCY_24H: 2     // >2 claims in 24h = high frequency
};

// Map a raw score to its canonical band key
const getBandForScore = (score) => {
  const clamped = Math.min(100, Math.max(0, Math.round(score)));
  if (clamped >= FRAUD_BANDS.LOW.min && clamped <= FRAUD_BANDS.LOW.max) {
    return "auto_approved";
  }
  if (clamped >= FRAUD_BANDS.MODERATE.min && clamped <= FRAUD_BANDS.MODERATE.max) {
    return "moderate";
  }
  return "under_review";
};

module.exports = {
  FRAUD_BANDS,
  PAYOUT_RULES,
  LAYER_CAPS,
  FRAUD_LAYERS,
  NETWORK_THRESHOLDS,
  BEHAVIORAL_THRESHOLDS,
  getBandForScore
};
