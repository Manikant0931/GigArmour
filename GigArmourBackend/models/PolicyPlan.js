const mongoose = require("mongoose");

const policyPlanSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      enum: ["bronze", "silver", "diamond"],
      unique: true
    },
    label: {
      type: String,
      required: true
    },
    description: {
      type: String,
      required: true
    },
    weeklyPrice: {
      type: Number,
      required: true,
      min: 1
    },
    premiumMultiplier: {
      type: Number,
      required: true,
      min: 0
    },
    payoutMultiplier: {
      type: Number,
      required: true,
      min: 0
    },
    coverageDetails: {
      heavy_rain: {
        threshold: Number,
        unit: String,
        operator: { type: String, enum: ["gt", "lt"], default: "gt" },
        payout: Number,
        label: String
      },
      extreme_heat: {
        threshold: Number,
        unit: String,
        operator: { type: String, enum: ["gt", "lt"], default: "gt" },
        payout: Number,
        label: String
      },
      flood_risk: {
        threshold: Number,
        unit: String,
        operator: { type: String, enum: ["gt", "lt"], default: "gt" },
        payout: Number,
        label: String
      },
      low_visibility: {
        threshold: Number,
        unit: String,
        operator: { type: String, enum: ["gt", "lt"], default: "gt" },
        payout: Number,
        label: String
      },
      aqi_spike: {
        threshold: Number,
        unit: String,
        operator: { type: String, enum: ["gt", "lt"], default: "gt" },
        payout: Number,
        label: String
      }
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("PolicyPlan", policyPlanSchema);
