const mongoose = require("mongoose");

const policySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    idempotencyKey: {
      type: String,
      index: true,
      sparse: true
    },
    weekStartDate: { type: Date, required: true },
    weekEndDate: { type: Date, required: true },
    previousWeekEndDate: { type: Date },
    premium: { type: Number, required: true },
    plan: {
      type: String,
      enum: ["bronze", "silver", "diamond"],
      required: true
    },
    riskTier: {
      type: String,
      enum: ["low", "medium", "high"],
      required: true
    },
    status: {
      type: String,
      enum: ["active", "expired", "cancelled"],
      default: "active",
      index: true
    },
    autoRenew: { type: Boolean, default: true },
    renewalCount: { type: Number, default: 0 },
    razorpayOrderId: { type: String, sparse: true, index: true },
    razorpayPaymentId: { type: String, sparse: true, unique: true, index: true },
    paymentStatus: {
      type: String,
      enum: ["paid", "pending"],
      default: "pending"
    },
    expiredAt: { type: Date },
    coverageDetails: {
      heavy_rain: {
        threshold: { type: Number },
        unit: { type: String },
        operator: { type: String, enum: ["gt", "lt"], default: "gt" },
        payout: { type: Number },
        label: { type: String }
      },
      extreme_heat: {
        threshold: { type: Number },
        unit: { type: String },
        operator: { type: String, enum: ["gt", "lt"], default: "gt" },
        payout: { type: Number },
        label: { type: String }
      },
      flood_risk: {
        threshold: { type: Number },
        unit: { type: String },
        operator: { type: String, enum: ["gt", "lt"], default: "gt" },
        payout: { type: Number },
        label: { type: String }
      },
      low_visibility: {
        threshold: { type: Number },
        unit: { type: String },
        operator: { type: String, enum: ["gt", "lt"], default: "gt" },
        payout: { type: Number },
        label: { type: String }
      },
      aqi_spike: {
        threshold: { type: Number },
        unit: { type: String },
        operator: { type: String, enum: ["gt", "lt"], default: "gt" },
        payout: { type: Number },
        label: { type: String }
      }
    }
  },
  { timestamps: true }
);

// Prevent multiple active policies for the same user in the same week
policySchema.index({ userId: 1, weekStartDate: 1 }, { unique: true });

// Index for querying active policies by user
policySchema.index({ userId: 1, status: 1, weekEndDate: 1 });

module.exports = mongoose.model("Policy", policySchema);
