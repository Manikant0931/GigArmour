const mongoose = require("mongoose");

const sessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    clerkId: {
      type: String,
      required: true,
      index: true
    },
    role: {
      type: String,
      enum: ["rider", "admin"],
      required: true,
      index: true
    },
    familyId: {
      type: String,
      required: true,
      index: true
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      index: true
    },
    previousTokenHashes: {
      type: [String],
      default: [],
      index: true
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true
    },
    absoluteExpiresAt: {
      type: Date,
      required: true
    },
    lastActivityAt: {
      type: Date,
      required: true,
      default: Date.now
    },
    userAgent: {
      type: String,
      default: null
    },
    ipAddress: {
      type: String,
      default: null
    },
    deviceFingerprint: {
      type: String,
      default: null,
      index: true
    },
    ipHash: {
      type: String,
      default: null,
      index: true
    },
    revokedAt: {
      type: Date,
      default: null,
      index: true
    },
    revokedReason: {
      type: String,
      default: null
    }
  },
  { timestamps: true }
);

sessionSchema.index({ userId: 1, revokedAt: 1 });
sessionSchema.index({ familyId: 1, revokedAt: 1 });

module.exports = mongoose.model("Session", sessionSchema);
