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
      enum: ["pending_verification", "active", "rejected", "expired", "cancelled"],
      default: "active",
      index: true
    },
    autoRenew: { type: Boolean, default: true },
    renewalCount: { type: Number, default: 0 },
    razorpayOrderId: { type: String, sparse: true, index: true, unique: true },
    razorpayPaymentId: { type: String, sparse: true, unique: true, index: true },
    paymentMethod: {
      type: String,
      enum: ["razorpay", "manual_upi"],
      default: "razorpay"
    },
    manualUtr: { type: String, sparse: true, unique: true, index: true },
    paymentRejectionReason: { type: String, default: "" },
    paymentReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    paymentReviewedAt: { type: Date, default: null },
    paymentStatus: {
      type: String,
      enum: ["paid", "pending", "rejected"],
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
policySchema.index(
  { userId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      paymentMethod: "manual_upi",
      status: "pending_verification"
    }
  }
);

// Index for querying active policies by user
policySchema.index({ userId: 1, status: 1, weekEndDate: 1 });

module.exports = mongoose.model("Policy", policySchema);
