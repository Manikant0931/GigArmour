const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
  clerkId: { type: String, required: true, unique: true, index: true },
  name: { type: String, trim: true },
  avatarUrl: { type: String, default: null },
  email: { type: String, unique: true, lowercase: true, trim: true },
  phone: { type: String, unique: true, sparse: true, trim: true },
  upiId: { type: String, trim: true, default: null },
  bankDetails: {
    accountHolderName: { type: String, trim: true, default: null },
    bankName: { type: String, trim: true, default: null },
    accountNumber: { type: String, trim: true, default: null },
    ifscCode: { type: String, trim: true, uppercase: true, default: null }
  },
  preferredPayoutMethod: { type: String, enum: ["upi", "bank"], default: "upi" },
  city: { type: String, trim: true },
  pincode: { type: String },
  platform: {
    type: String,
    enum: ["Zomato", "Swiggy", "Amazon", "Zepto", "Blinkit"],
    required: false
  },
  averageDailyDeliveries: { type: Number },
  workHoursPerDay: { type: Number },
  location: {
    lat: { type: Number },
    lon: { type: Number }
  },
  lastKnownLocation: {
    lat: { type: Number },
    lng: { type: Number },
    updatedAt: { type: Date }
  },
  locationUpdatedAt: { type: Date, default: null },
  isOnboarded: { type: Boolean, default: false },
  role: { type: String, enum: ["rider", "admin"], default: "rider" },
  lastLoginAt: { type: Date, default: null },
  lastActiveAt: { type: Date, default: null },
  loginCount: { type: Number, default: 0 },
  lastLoginIp: { type: String, default: null },
  lastUserAgent: { type: String, default: null },
  lastIpHash: { type: String, default: null, index: true },
  deviceFingerprint: { type: String, default: null, index: true },
  lastSessionId: { type: String, default: null },
  revokedSessionId: { type: String, default: null },
  clerkLastSignInAt: { type: Date, default: null },
  authProvider: { type: String, default: null },
  createdAt: { type: Date, default: Date.now }
});

userSchema.virtual("isNewWorker").get(function () {
  if (!this.createdAt) {
    return false;
  }

  const ageMs = Date.now() - this.createdAt.getTime();
  return ageMs < 28 * 24 * 60 * 60 * 1000;
});

module.exports = mongoose.model("User", userSchema);
