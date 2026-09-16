const mongoose = require("mongoose");

const payoutSchema = new mongoose.Schema(
  {
    claimId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Claim",
      required: true,
      index: true
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    tranche: {
      type: String,
      enum: [
        "full",
        "admin_approved",
        "manual_retry"
      ],
      required: true
    },
    amount: { type: Number, required: true },
    currency: { type: String, default: "INR" },
    mode: { type: String, enum: ["UPI", "IMPS", "NEFT"], default: "UPI" },
    destinationSummary: { type: String, default: null },
    status: {
      type: String,
      enum: ["pending", "processed", "failed"],
      default: "pending",
      index: true
    },
    razorpayPayoutId: { type: String, sparse: true, index: true },
    idempotencyKey: { type: String, sparse: true, unique: true, index: true },
    utr: { type: String, sparse: true },
    attemptCount: { type: Number, default: 0 },
    failureReason: { type: String },
    processedAt: { type: Date }
  },
  { timestamps: true }
);

payoutSchema.index({ claimId: 1, tranche: 1 });
payoutSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model("Payout", payoutSchema);
