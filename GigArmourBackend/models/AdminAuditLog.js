const mongoose = require("mongoose");

const adminAuditLogSchema = new mongoose.Schema(
  {
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    adminEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true
    },
    adminName: {
      type: String,
      trim: true
    },
    action: {
      type: String,
      enum: [
        "CLAIM_FUND_APPROVED",
        "CLAIM_FUND_REJECTED",
        "CLAIM_FUND_BULK_APPROVED",
        "CLAIM_STATUS_OVERRIDE",
        "APPEAL_DECISION",
        "TRIGGER_SIMULATION",
        "PAYOUT_MANUAL_PROCESS",
        "PAYOUT_RETRY",
        "USER_ROLE_UPDATED",
        "POLICY_PAYMENT_APPROVED",
        "POLICY_PAYMENT_REJECTED"
      ],
      required: true,
      index: true
    },
    targetType: {
      type: String,
      enum: ["claim", "payout", "weather", "user", "policy"],
      required: true,
      index: true
    },
    targetId: {
      type: String,
      index: true
    },
    previousState: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    newState: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    note: {
      type: String,
      default: ""
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    ipAddress: {
      type: String,
      default: null
    }
  },
  { timestamps: true }
);

// Indexes for common admin audit queries
adminAuditLogSchema.index({ adminId: 1, createdAt: -1 });
adminAuditLogSchema.index({ action: 1, createdAt: -1 });
adminAuditLogSchema.index({ targetType: 1, targetId: 1 });
adminAuditLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model("AdminAuditLog", adminAuditLogSchema);
