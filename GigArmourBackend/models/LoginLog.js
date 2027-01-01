const mongoose = require("mongoose");

const loginLogSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    clerkId: { type: String, required: true, index: true },
    sessionId: { type: String, sparse: true, index: true },
    email: { type: String, lowercase: true, trim: true, default: null },
    name: { type: String, trim: true, default: null },
    role: { type: String, enum: ["rider", "admin"], default: "rider" },
    isOnboarded: { type: Boolean, default: false },
    authProvider: { type: String, default: null },
    ipAddress: { type: String, default: null },
    userAgent: { type: String, default: null },
    ipHash: { type: String, default: null, index: true },
    deviceFingerprint: { type: String, default: null, index: true },
    deviceSummary: { type: String, default: "Unknown device" }
  },
  { timestamps: true }
);

loginLogSchema.index({ createdAt: -1 });
loginLogSchema.index({ userId: 1, createdAt: -1 });
loginLogSchema.index({ userId: 1, sessionId: 1 });

module.exports = mongoose.model("LoginLog", loginLogSchema);
