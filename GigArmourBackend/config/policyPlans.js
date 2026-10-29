/**
 * Canonical plan definitions — Single source of truth for all GigArmour insurance plans.
 *
 * All multipliers, thresholds, and payouts are defined here once.
 * The database PolicyPlan collection is synced from this file via upsert on startup.
 * Frontend must render strictly from backend API responses; no hardcoded plan data.
 */

const SILVER_TRIGGERS = {
  heavy_rain: {
    threshold: 100,
    unit: "mm / 3 hr",
    operator: "gt",
    payout: 500,
    label: "Heavy rain"
  },
  extreme_heat: {
    threshold: 45,
    unit: "\u00B0C",
    operator: "gt",
    payout: 400,
    label: "Extreme heat"
  },
  flood_risk: {
    threshold: 200,
    unit: "mm / day",
    operator: "gt",
    payout: 1000,
    label: "Flood risk"
  },
  low_visibility: {
    threshold: 200,
    unit: "m",
    operator: "lt",
    payout: 300,
    label: "Low visibility"
  },
  aqi_spike: {
    threshold: 400,
    unit: "AQI",
    operator: "gt",
    payout: 500,
    label: "AQI spike"
  }
};

const applyMultiplier = (value, multiplier) => Math.round(value * multiplier);

const policyPlans = {
  bronze: {
    key: "bronze",
    name: "bronze",
    label: "Bronze",
    description: "Budget protection — higher thresholds, lower payouts.",
    isActive: true,
    weeklyPrice: 30,
    premiumMultiplier: 0.5,
    payoutMultiplier: 0.75,
    coverageDetails: {
      heavy_rain: {
        ...SILVER_TRIGGERS.heavy_rain,
        threshold: applyMultiplier(SILVER_TRIGGERS.heavy_rain.threshold, 1.25),
        payout: applyMultiplier(SILVER_TRIGGERS.heavy_rain.payout, 0.75)
      },
      extreme_heat: {
        ...SILVER_TRIGGERS.extreme_heat,
        threshold: applyMultiplier(SILVER_TRIGGERS.extreme_heat.threshold, 1.11),
        payout: applyMultiplier(SILVER_TRIGGERS.extreme_heat.payout, 0.75)
      },
      flood_risk: {
        ...SILVER_TRIGGERS.flood_risk,
        threshold: applyMultiplier(SILVER_TRIGGERS.flood_risk.threshold, 1.25),
        payout: applyMultiplier(SILVER_TRIGGERS.flood_risk.payout, 0.75)
      },
      low_visibility: {
        ...SILVER_TRIGGERS.low_visibility,
        threshold: applyMultiplier(SILVER_TRIGGERS.low_visibility.threshold, 1.25),
        payout: applyMultiplier(SILVER_TRIGGERS.low_visibility.payout, 0.75)
      },
      aqi_spike: {
        ...SILVER_TRIGGERS.aqi_spike,
        threshold: applyMultiplier(SILVER_TRIGGERS.aqi_spike.threshold, 1.25),
        payout: applyMultiplier(SILVER_TRIGGERS.aqi_spike.payout, 0.75)
      }
    }
  },
  silver: {
    key: "silver",
    name: "silver",
    label: "Silver",
    description: "Balanced protection — baseline triggers and payouts (recommended).",
    isActive: true,
    weeklyPrice: 60,
    premiumMultiplier: 1.0,
    payoutMultiplier: 1.0,
    coverageDetails: SILVER_TRIGGERS
  },
  diamond: {
    key: "diamond",
    name: "diamond",
    label: "Diamond",
    description: "Maximum protection — lower thresholds, higher payouts.",
    isActive: true,
    weeklyPrice: 90,
    premiumMultiplier: 1.5,
    payoutMultiplier: 1.5,
    coverageDetails: {
      heavy_rain: {
        ...SILVER_TRIGGERS.heavy_rain,
        threshold: applyMultiplier(SILVER_TRIGGERS.heavy_rain.threshold, 0.8),
        payout: applyMultiplier(SILVER_TRIGGERS.heavy_rain.payout, 1.5)
      },
      extreme_heat: {
        ...SILVER_TRIGGERS.extreme_heat,
        threshold: applyMultiplier(SILVER_TRIGGERS.extreme_heat.threshold, 0.96),
        payout: applyMultiplier(SILVER_TRIGGERS.extreme_heat.payout, 1.5)
      },
      flood_risk: {
        ...SILVER_TRIGGERS.flood_risk,
        threshold: applyMultiplier(SILVER_TRIGGERS.flood_risk.threshold, 0.8),
        payout: applyMultiplier(SILVER_TRIGGERS.flood_risk.payout, 1.5)
      },
      low_visibility: {
        ...SILVER_TRIGGERS.low_visibility,
        threshold: applyMultiplier(SILVER_TRIGGERS.low_visibility.threshold, 0.8),
        payout: applyMultiplier(SILVER_TRIGGERS.low_visibility.payout, 1.5)
      },
      aqi_spike: {
        ...SILVER_TRIGGERS.aqi_spike,
        threshold: applyMultiplier(SILVER_TRIGGERS.aqi_spike.threshold, 0.8),
        payout: applyMultiplier(SILVER_TRIGGERS.aqi_spike.payout, 1.5)
      }
    }
  }
};

const getPlanByKey = (key) => policyPlans[key];

const getAllPlans = () => Object.values(policyPlans);

const getDefaultPlanKey = () => "silver";

module.exports = {
  policyPlans,
  getPlanByKey,
  getAllPlans,
  getDefaultPlanKey,
  SILVER_TRIGGERS,
  applyMultiplier
};
