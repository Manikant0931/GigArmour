const mongoose = require("mongoose");

const claimSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    policyId: { type: mongoose.Schema.Types.ObjectId, ref: "Policy", required: true },

    triggerType: {
      type: String,
      enum: [
        "heavy_rain",
        "extreme_heat",
        "flood_risk",
        "low_visibility",
        "aqi_spike"
      ],
      required: true
    },
    triggerSource: {
      type: String,
      enum: ["automated", "manual_check", "admin_simulator"],
      default: "automated"
    },
    ipHash: { type: String, default: null },
    deviceFingerprint: { type: String, default: null },
    cityId: { type:String, index:true, default:null },
    triggerEventId: { type:String, sparse:true, index:true },
    riderId: { type:mongoose.Schema.Types.ObjectId, ref:"User", index:true },
    disruptionDetectedAt: { type:Date, default:null },
    graceExpiresAt: { type:Date, default:null },
    reviewDueAt: { type:Date, default:null },
    triggerValue: { type: Number, required: true },
    threshold: { type: Number, required: true },
    thresholdSnapshot: { type: mongoose.Schema.Types.Mixed },
    weatherSnapshot: { type: mongoose.Schema.Types.Mixed },

    dedupKey: { type: String, index: true, sparse: true },

    claimAmount: { type: Number, required: true },
    payoutAmount: { type: Number },

    status: {
      type: String,
      enum: [
        "triggered",
        "scored",
        "pending_approval",
        "under_review",
        "provisional",
        "held",
        "appealed",
        "approved",
        "rejected",
        "paid"
      ],
      default: "pending_approval",
      index: true
    },

    paymentStatus: {
      type: String,
      enum: [
        "awaiting_approval",
        "awaiting_manual_payout",
        "awaiting_upi",
        "queued",
        "processing",
        "processed",
        "failed"
      ],
      default: "awaiting_approval",
      index: true
    },
    fraudRecommendation: {
      type: String,
      enum: ["fast_track_approve", "review_carefully", "high_risk_hold"]
    },
    fundApproval: {
      status: {
        type: String,
        enum: ["pending", "approved", "rejected"],
        default: "pending"
      },
      approvedAmount: { type: Number, default: 0 },
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
      reviewedByName: { type: String, default: null },
      reviewedAt: { type: Date, default: null },
      adminNote: { type: String, default: "" }
    },
    payoutBreakdown: {
      totalAmount: { type: Number, default: 0 },
      paidAmount: { type: Number, default: 0 },
      instantAmount: { type: Number },
      pendingAmount: { type: Number },
      pendingForHours: { type: Number },
      pendingReleaseAt: { type: Date }
    },

    fraudRiskScore: { type: Number, min: 0, max: 100, index: true },
    riskScore: { type: Number, min: 0, max: 100 },
    fraudFlags: [{ type: String }],

    fraudAssessment: {
      layerScores: {
        gps: { type: Number, default: 0 },
        behavioral: { type: Number, default: 0 },
        network: { type: Number, default: 0 },
        crossCheck: { type: Number, default: 0 }
      },
      signals: [
        {
          code: { type: String },
          layer: {
            type: String,
            enum: [
              "layer1_gps",
              "layer2_behavioral",
              "layer3_network",
              "layer4_crosscheck",
              "gps",
              "behavioral",
              "network",
              "cross_check"
            ]
          },
          severity: {
            type: String,
            enum: ["low", "medium", "high"]
          },
          points: { type: Number },
          summary: { type: String },
          detail: { type: String },
          linkedAccountCount: { type: Number, min: 1 }
        }
      ],
      evaluatedAt: { type: Date }
    },
    riskBreakdown: [
      {
        layer: {
          type: String,
          enum: [
            "layer1_gps",
            "layer2_behavioral",
            "layer3_network",
            "layer4_crosscheck",
            "gps",
            "behavioral",
            "network",
            "cross_check"
          ]
        },
        code: { type: String },
        points: { type: Number, default: 0 },
        summary: { type: String },
        ruleName: { type: String },
        weight: { type: Number },
        explanation: { type: String },
        linkedAccountCount: { type: Number, min: 1 }
      }
    ],

    appeal: {
      isAppealed: { type: Boolean, default: false },
      reason: { type: String },
      evidenceNotes: { type: String },
      submittedAt: { type: Date },
      decision: {
        type: String,
        enum: ["none", "pending", "overturned", "upheld"],
        default: "none"
      },
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      reviewedAt: { type: Date },
      adminNote: { type: String }
    },

    statusHistory: [
      {
        status: { type: String, required: true },
        actorRole: {
          type: String,
          enum: ["system", "rider", "admin"],
          required: true
        },
        actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        title: { type: String, required: true },
        note: { type: String },
        timestamp: { type: Date, default: Date.now }
      }
    ],

    razorpayPayoutId: { type: String },
    payoutSentAt: { type: Date },
    utr: { type: String, default: null }
  },
  { timestamps: true }
);

claimSchema.index({ userId: 1, status: 1 });
claimSchema.index({ status: 1, createdAt: -1 });
claimSchema.index({ riderId:1, triggerEventId:1 }, { unique:true, sparse:true });
claimSchema.index({ cityId:1, status:1, createdAt:-1 }, { sparse:true });
claimSchema.index({ ipHash: 1, createdAt: -1 });
claimSchema.index({ deviceFingerprint: 1, createdAt: -1 });

module.exports = mongoose.model("Claim", claimSchema);
