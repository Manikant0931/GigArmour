const mongoose = require("mongoose");
const z = require("zod");

const Claim = require("../models/Claim");
const User = require("../models/User");
const Payout = require("../models/Payout");
const AdminAuditLog = require("../models/AdminAuditLog");
const { logAdminAction } = require("../services/auditLogService");

/* ------------------------------------------------------------------ */
/* Claims State Machine                                               */
/* ------------------------------------------------------------------ */
const ALLOWED_TRANSITIONS = {
  triggered: ["scored"],
  scored: ["pending_approval", "under_review", "provisional", "held", "approved"],
  pending_approval: ["under_review", "approved", "rejected", "held"],
  under_review: ["approved", "rejected", "pending_approval"],
  approved: ["paid"],
  provisional: ["under_review", "approved", "rejected"],
  held: ["under_review", "approved", "rejected"],
  rejected: ["under_review"],
  paid: []
};

const isValidTransition = (from, to) => {
  return ALLOWED_TRANSITIONS[from] && ALLOWED_TRANSITIONS[from].includes(to);
};

/* ------------------------------------------------------------------ */
/* Zod validation schemas                                             */
/* ------------------------------------------------------------------ */
const appealSchema = z.object({
  reason: z.string().trim().min(15, "Appeal reason must be at least 15 characters").max(500),
  evidenceNotes: z.string().trim().max(500).optional()
});

const adminStatusSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  approvedAmount: z.number().positive().optional(),
  adminNote: z.string().trim().min(5, "Admin note must be at least 5 characters").max(500)
});

const bulkFundApprovalSchema = z.object({
  claimIds: z.array(z.string()).min(1).max(25),
  adminNote: z.string().trim().min(5).max(300)
});

const adminClaimsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(15),
  search: z.string().trim().optional(),
  status: z
    .enum([
      "all",
      "pending_approval",
      "under_review",
      "provisional",
      "held",
      "approved",
      "rejected",
      "paid"
    ])
    .default("all"),
  triggerType: z
    .enum(["all", "heavy_rain", "extreme_heat", "flood_risk", "low_visibility", "aqi_spike"])
    .default("all"),
  city: z.string().trim().optional(),
  riskBand: z.enum(["all", "low", "medium", "high"]).default("all"),
  paymentStatus: z
    .enum([
      "all",
      "awaiting_approval",
      "awaiting_manual_payout",
      "awaiting_upi",
      "queued",
      "processing",
      "processed",
      "failed"
    ])
    .default("all"),
  appealedOnly: z.enum(["true", "false"]).optional(),
  sortBy: z.enum(["newest", "oldest", "highest_fraud", "highest_amount"]).default("newest")
});

/* ------------------------------------------------------------------ */
/* Response sanitization                                              */
/* ------------------------------------------------------------------ */
const sanitizeClaimForRider = (claim) => {
  const obj = claim.toObject ? claim.toObject() : claim;
  return {
    _id: obj._id,
    userId: obj.userId,
    policyId: obj.policyId,
    triggerType: obj.triggerType,
    triggerSource: obj.triggerSource,
    triggerValue: obj.triggerValue,
    threshold: obj.threshold,
    thresholdSnapshot: obj.thresholdSnapshot,
    claimAmount: obj.claimAmount,
    payoutAmount: obj.payoutAmount || obj.claimAmount,
    status: obj.status,
    paymentStatus: obj.paymentStatus,
    fundApproval: obj.fundApproval
      ? {
          status: obj.fundApproval.status,
          approvedAmount: obj.fundApproval.approvedAmount,
          reviewedAt: obj.fundApproval.reviewedAt,
          adminNote: obj.fundApproval.adminNote
        }
      : undefined,
    utr: obj.utr || null,
    payoutSentAt: obj.payoutSentAt || null,
    payoutBreakdown: obj.payoutBreakdown,
    fraudFlags: obj.fraudFlags,
    statusHistory: obj.statusHistory,
    appeal: obj.appeal,
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
    canAppeal: ["rejected", "held"].includes(obj.status) && !obj.appeal?.isAppealed
  };
};

const sanitizeClaimForAdmin = (claim) => {
  return claim.toObject ? claim.toObject() : claim;
};

const riskBandToScoreFilter = (band) => {
  switch (band) {
    case "low":
      return { $gte: 0, $lte: 30 };
    case "medium":
      return { $gte: 31, $lte: 60 };
    case "high":
      return { $gte: 61, $lte: 100 };
    default:
      return null;
  }
};

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */
const appendStatusHistory = (claim, status, actorRole, actorId, title, note) => {
  claim.statusHistory = claim.statusHistory || [];
  claim.statusHistory.push({
    status,
    actorRole,
    actorId,
    title,
    note,
    timestamp: new Date()
  });
};

/* ------------------------------------------------------------------ */
/* Controller                                                         */
/* ------------------------------------------------------------------ */
const claimsController = {
  /* -------- Rider: list own claims -------- */
  getMyClaims: async (req, res) => {
    try {
      const userId = req.user._id;
      const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
      const statusFilter = req.query.status;

      const filter = { userId };
      if (statusFilter) {
        filter.status = statusFilter;
      }

      const [claims, totalCount, summaryAgg] = await Promise.all([
        Claim.find(filter)
          .sort({ createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        Claim.countDocuments(filter),
        Claim.aggregate([
          { $match: { userId } },
          {
            $group: {
              _id: null,
              totalClaims: { $sum: 1 },
              totalPaidAmount: {
                $sum: {
                  $cond: [
                    { $eq: ["$status", "paid"] },
                    { $ifNull: ["$payoutBreakdown.paidAmount", "$claimAmount"] },
                    0
                  ]
                }
              },
              pendingApprovalAmount: {
                $sum: {
                  $cond: [
                    { $in: ["$status", ["pending_approval", "provisional", "held", "under_review", "approved"]] },
                    "$claimAmount",
                    0
                  ]
                }
              },
              underReviewCount: {
                $sum: { $cond: [{ $in: ["$status", ["under_review", "held"]] }, 1, 0] }
              }
            }
          }
        ])
      ]);

      const sanitizedClaims = claims.map((c) => sanitizeClaimForRider(c));
      const agg = summaryAgg[0] || {
        totalPaidAmount: 0,
        pendingApprovalAmount: 0,
        totalClaims: 0,
        underReviewCount: 0
      };

      return res.status(200).json({
        claims: sanitizedClaims,
        summary: {
          totalPaidAmount: Math.round(agg.totalPaidAmount || 0),
          pendingApprovalAmount: Math.round(agg.pendingApprovalAmount || 0),
          totalClaims: agg.totalClaims || 0,
          underReviewCount: agg.underReviewCount || 0
        },
        pagination: {
          page,
          limit,
          total: totalCount,
          totalPages: Math.ceil(totalCount / limit)
        }
      });
    } catch (error) {
      console.error("[ClaimsController] Error fetching claims:", error.message);
      return res.status(500).json({ message: "Unable to fetch claims" });
    }
  },

  /* -------- Rider: single claim detail -------- */
  getClaimById: async (req, res) => {
    try {
      const userId = req.user._id;
      const { claimId } = req.params;

      if (!mongoose.Types.ObjectId.isValid(claimId)) {
        return res.status(400).json({ message: "Invalid claim ID" });
      }

      const isAdmin = req.user.role === "admin";
      const query = isAdmin ? { _id: claimId } : { _id: claimId, userId };
      let claimQuery = Claim.findOne(query);
      if (isAdmin) {
        claimQuery = claimQuery.populate(
          "userId",
          "name email phone city pincode platform upiId bankDetails preferredPayoutMethod"
        );
      }
      const claim = await claimQuery.lean();
      if (!claim) {
        return res.status(404).json({ message: "Claim not found" });
      }

      const payload = isAdmin ? sanitizeClaimForAdmin(claim) : sanitizeClaimForRider(claim);
      if (isAdmin) {
        payload.payouts = await Payout.find({ claimId: claim._id }).sort({ createdAt: -1 }).lean();
      }

      return res.status(200).json({ claim: payload });
    } catch (error) {
      console.error("[ClaimsController] Error fetching claim:", error.message);
      return res.status(500).json({ message: "Unable to fetch claim" });
    }
  },

  /* -------- Rider: manual weather check -------- */
  manualCheck: async (req, res) => {
    try {
      const userId = req.user._id;
      const { lat, lon } = req.body || {};
      const triggerEngine = require("../services/triggerEngine");

      const coords = lat && lon ? { lat: Number(lat), lon: Number(lon) } : null;
      if (coords) {
        await User.findByIdAndUpdate(
          userId,
          { location: { lat: coords.lat, lon: coords.lon }, locationUpdatedAt: new Date() },
          { new: false }
        );
      }
      const result = await triggerEngine.checkTriggersForUser(userId, coords, {
        triggerSource: "manual_check"
      });

      if (!result.triggered) {
        return res.status(200).json({
          triggered: false,
          message: result.claims?.length
            ? "No new disruptions detected."
            : "All clear! No disruptions in your area.",
          weatherSnapshot: result.weatherSnapshot
        });
      }

      return res.status(200).json({
        triggered: true,
        claims: result.claims.map((c) => sanitizeClaimForRider(c)),
        weatherSnapshot: result.weatherSnapshot
      });
    } catch (error) {
      console.error("[ClaimsController] Manual trigger check failed:", error.message);
      return res.status(500).json({ message: "Manual trigger check failed" });
    }
  },

  /* -------- Rider: appeal a rejected claim -------- */
  appealClaim: async (req, res) => {
    try {
      const userId = req.user._id;
      const { claimId } = req.params;

      if (!mongoose.Types.ObjectId.isValid(claimId)) {
        return res.status(400).json({ message: "Invalid claim ID" });
      }

      const parsed = appealSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          message: "Validation failed",
          errors: parsed.error.flatten().fieldErrors
        });
      }

      const { reason, evidenceNotes } = parsed.data;

      const claim = await Claim.findOne({ _id: claimId, userId });
      if (!claim) {
        return res.status(404).json({ message: "Claim not found" });
      }

      if (!["rejected", "held"].includes(claim.status)) {
        return res.status(409).json({
          message: "Only held or rejected claims can be appealed",
          code: "APPEAL_INVALID_STATE"
        });
      }

      if (claim.appeal && claim.appeal.isAppealed) {
        return res.status(409).json({
          message: "This claim has already been appealed",
          code: "APPEAL_ALREADY_SUBMITTED"
        });
      }

      claim.appeal = {
        isAppealed: true,
        reason,
        evidenceNotes: evidenceNotes || "",
        submittedAt: new Date(),
        decision: "pending",
        reviewedBy: null,
        reviewedAt: null,
        adminNote: ""
      };

      if (!isValidTransition(claim.status, "under_review")) {
        return res.status(409).json({
          message: "Cannot transition claim to under_review at this time",
          code: "INVALID_TRANSITION"
        });
      }

      appendStatusHistory(
        claim,
        "under_review",
        "rider",
        userId,
        "Rider submitted an appeal",
        `Reason: ${reason}${evidenceNotes ? `. Evidence: ${evidenceNotes}` : ""}`
      );

      claim.status = "under_review";
      await claim.save();

      return res.status(200).json({
        message: "Appeal submitted successfully",
        claim: sanitizeClaimForRider(claim)
      });
    } catch (error) {
      console.error("[ClaimsController] Appeal error:", error.message);
      return res.status(500).json({ message: "Unable to submit appeal" });
    }
  },

  /* -------- Admin: list all claims with search, filters, pagination -------- */
  getAllClaims: async (req, res) => {
    try {
      if (req.user.role !== "admin") {
        return res.status(403).json({ message: "Forbidden" });
      }

      const parsed = adminClaimsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        return res.status(400).json({
          message: "Validation failed",
          errors: parsed.error.flatten().fieldErrors
        });
      }

      const {
        page,
        limit,
        search,
        status,
        triggerType,
        city,
        riskBand,
        paymentStatus,
        appealedOnly,
        sortBy
      } = parsed.data;

      const filters = {};

      // Status filter
      if (status !== "all") {
        filters.status = status;
      }

      // Trigger type filter
      if (triggerType !== "all") {
        filters.triggerType = triggerType;
      }

      // City filter (resolve matching User IDs since userId is an ObjectId ref)
      if (city) {
        const escapedCity = city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const cityUsers = await User.find({
          city: { $regex: new RegExp(escapedCity, "i") }
        })
          .select("_id")
          .lean();
        filters.userId = { $in: cityUsers.map((u) => u._id) };
      }

      // Risk band filter (maps to fraudRiskScore ranges)
      const scoreFilter = riskBandToScoreFilter(riskBand);
      if (scoreFilter) {
        filters.fraudRiskScore = scoreFilter;
      }

      // Payment status filter
      if (paymentStatus !== "all") {
        filters.paymentStatus = paymentStatus;
      }

      // Appeal filter
      if (appealedOnly === "true") {
        filters["appeal.isAppealed"] = true;
      }

      // Search: match claim _id (if valid ObjectId) or matching rider User docs
      if (search) {
        const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const rx = new RegExp(escapedSearch, "i");
        const matchingUsers = await User.find({
          $or: [
            { name: rx },
            { email: rx },
            { city: rx },
            { platform: rx },
            { phone: rx }
          ]
        })
          .select("_id")
          .lean();
        const searchConditions = [];
        if (mongoose.Types.ObjectId.isValid(search)) {
          searchConditions.push({ _id: new mongoose.Types.ObjectId(search) });
        }
        if (matchingUsers.length > 0) {
          searchConditions.push({
            userId: { $in: matchingUsers.map((u) => u._id) }
          });
        }
        if (searchConditions.length === 0) {
          // Guaranteed empty result without throwing
          filters._id = null;
        } else {
          filters.$and = [...(filters.$and || []), { $or: searchConditions }];
        }
      }

      // Sort
      let sortOption = { createdAt: -1 };
      switch (sortBy) {
        case "oldest":
          sortOption = { createdAt: 1 };
          break;
        case "highest_fraud":
          sortOption = { fraudRiskScore: -1, createdAt: -1 };
          break;
        case "highest_amount":
          sortOption = { claimAmount: -1, createdAt: -1 };
          break;
      }

      const [claims, totalCount] = await Promise.all([
        Claim.find(filters)
          .populate(
            "userId",
            "name email phone city pincode platform role upiId bankDetails preferredPayoutMethod createdAt"
          )
          .populate("policyId", "plan premium riskTier")
          .sort(sortOption)
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        Claim.countDocuments(filters)
      ]);

      // Batch fetch payouts for all returned claims (no N+1)
      const claimIds = claims.map((c) => c._id);
      const payoutsByClaim = {};
      if (claimIds.length > 0) {
        const payouts = await Payout.find({ claimId: { $in: claimIds } }).lean();
        payouts.forEach((p) => {
          if (!payoutsByClaim[p.claimId]) {
            payoutsByClaim[p.claimId] = [];
          }
          payoutsByClaim[p.claimId].push(p);
        });
      }

      // Queue counts for admin dashboard
      const [
        underReviewCount,
        pendingAppealsCount,
        pendingApprovalCount,
        failedPayoutsCount,
        totalClaimsCount
      ] = await Promise.all([
        Claim.countDocuments({ status: { $in: ["under_review", "held"] } }),
        Claim.countDocuments({ "appeal.isAppealed": true, "appeal.decision": "pending" }),
        Claim.countDocuments({ status: { $in: ["pending_approval", "provisional"] } }),
        Payout.countDocuments({ status: "failed" }),
        Claim.countDocuments({})
      ]);

      const sanitizedClaims = claims.map((c) => {
        const obj = sanitizeClaimForAdmin(c);
        obj.payouts = payoutsByClaim[c._id] || [];
        return obj;
      });

      return res.status(200).json({
        claims: sanitizedClaims,
        pagination: {
          page,
          limit,
          total: totalCount,
          totalPages: Math.ceil(totalCount / limit)
        },
        queueCounts: {
          underReview: underReviewCount,
          pendingAppeals: pendingAppealsCount,
          pendingApproval: pendingApprovalCount,
          failedPayouts: failedPayoutsCount,
          totalClaims: totalClaimsCount
        }
      });
    } catch (error) {
      console.error("[ClaimsController] Error fetching all claims:", error.message);
      return res.status(500).json({ message: "Unable to fetch claims" });
    }
  },

  /* -------- Admin: approve or reject fund authorization -------- */
  adminUpdateClaimStatus: async (req, res) => {
    try {
      const { claimId } = req.params;
      if (!mongoose.Types.ObjectId.isValid(claimId)) {
        return res.status(400).json({ message: "Invalid claim ID" });
      }
      const parsed = adminStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          message: "Validation failed",
          errors: parsed.error.flatten().fieldErrors
        });
      }
      const { decision, approvedAmount, adminNote } = parsed.data;
      const claim = await Claim.findById(claimId);
      if (!claim) {
        return res.status(404).json({ message: "Claim not found" });
      }
      const previousStatus = claim.status;
      if (!["pending_approval", "under_review", "held", "provisional"].includes(claim.status)) {
        return res.status(409).json({
          message: `Claim in '${claim.status}' state cannot be adjudicated`,
          code: "INVALID_FUND_APPROVAL_STATE"
        });
      }
      if (claim.status === "paid") {
        return res.status(409).json({
          message: "Cannot modify a paid claim",
          code: "CLAIM_ALREADY_PAID"
        });
      }
      const isAppealResolution =
        claim.appeal && claim.appeal.isAppealed && claim.appeal.decision === "pending";
      const now = new Date();

      if (decision === "approved") {
        const finalAmount = approvedAmount ?? claim.claimAmount;
        if (!Number.isFinite(finalAmount) || finalAmount < 1 || finalAmount > claim.claimAmount) {
          return res.status(400).json({
            message: `Approved amount must be between ₹1 and ₹${claim.claimAmount}`,
            code: "INVALID_APPROVED_AMOUNT"
          });
        }
        claim.fundApproval = {
          status: "approved",
          approvedAmount: finalAmount,
          reviewedBy: req.user._id,
          reviewedByName: req.user.name,
          reviewedAt: now,
          adminNote
        };
        claim.status = "approved";
        claim.paymentStatus = "awaiting_manual_payout";
        if (isAppealResolution) {
          claim.appeal.decision = "overturned";
          claim.appeal.reviewedBy = req.user._id;
          claim.appeal.reviewedAt = now;
          claim.appeal.adminNote = adminNote;
        }
        appendStatusHistory(
          claim,
          "approved",
          "admin",
          req.user._id,
          "Admin approved claim",
          `Approved ₹${finalAmount} — awaiting manual transfer by admin`
        );
      } else {
        claim.fundApproval = {
          status: "rejected",
          approvedAmount: 0,
          reviewedBy: req.user._id,
          reviewedByName: req.user.name,
          reviewedAt: now,
          adminNote
        };
        if (isAppealResolution) {
          claim.appeal.decision = "upheld";
          claim.appeal.reviewedBy = req.user._id;
          claim.appeal.reviewedAt = now;
          claim.appeal.adminNote = adminNote;
        }
        claim.paymentStatus = "awaiting_approval";
        claim.status = "rejected";
        appendStatusHistory(
          claim,
          "rejected",
          "admin",
          req.user._id,
          "Admin rejected claim",
          adminNote
        );
      }
      await claim.save();
      await logAdminAction({
        req,
        action: decision === "approved" ? "CLAIM_FUND_APPROVED" : "CLAIM_FUND_REJECTED",
        targetType: "claim",
        targetId: claim._id.toString(),
        previousState: { status: previousStatus },
        newState: {
          status: claim.status,
          paymentStatus: claim.paymentStatus,
          fundApproval: claim.fundApproval
        },
        note: adminNote,
        metadata: {
          isAppealResolution,
          previousStatus,
          decision,
          approvedAmount: claim.fundApproval.approvedAmount
        }
      });
      return res.status(200).json({
        message: decision === "approved"
          ? "Claim approved. Transfer funds manually and click Mark as Paid with the UTR."
          : "Claim rejected",
        claim: sanitizeClaimForAdmin(claim)
      });
    } catch (error) {
      console.error("[ClaimsController] Admin status update error:", error.message);
      return res.status(500).json({ message: "Unable to update claim status" });
    }
  },

  bulkApproveFunds: async (req, res) => {
    const parsed = bulkFundApprovalSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        message: "Validation failed",
        errors: parsed.error.flatten().fieldErrors
      });
    }
    const { claimIds, adminNote } = parsed.data;
    const failedItems = [];
    let approvedCount = 0;
    for (const claimId of claimIds) {
      if (!mongoose.Types.ObjectId.isValid(claimId)) {
        failedItems.push({ claimId, reason: "Invalid claim ID" });
        continue;
      }
      const claim = await Claim.findById(claimId);
      if (!claim) {
        failedItems.push({ claimId, reason: "Claim not found" });
        continue;
      }
      if (
        claim.status !== "pending_approval" ||
        !(claim.fraudRiskScore >= 0 && claim.fraudRiskScore <= 30)
      ) {
        failedItems.push({ claimId, reason: "Claim is not eligible for low-risk bulk approval" });
        continue;
      }
      const now = new Date();
      const amount = claim.claimAmount;
      claim.fundApproval = {
        status: "approved",
        approvedAmount: amount,
        reviewedBy: req.user._id,
        reviewedByName: req.user.name,
        reviewedAt: now,
        adminNote
      };
      claim.status = "approved";
      claim.paymentStatus = "awaiting_manual_payout";
      appendStatusHistory(
        claim,
        "approved",
        "admin",
        req.user._id,
        "Bulk admin approved claim",
        `Approved ₹${amount} — awaiting manual transfer by admin`
      );
      await claim.save();
      approvedCount++;
    }
    await logAdminAction({
      req,
      action: "CLAIM_FUND_BULK_APPROVED",
      targetType: "claim",
      targetId: null,
      previousState: null,
      newState: { approvedCount, failedCount: failedItems.length },
      note: adminNote,
      metadata: { claimIds, approvedCount, failedItems }
    });
    return res.status(200).json({ approvedCount, failedItems });
  },

  getAuditLogs: async (req, res) => {
    try {
      const limit = Math.min(Math.max(Number(req.query.limit) || 25, 1), 100);
      const logs = await AdminAuditLog.find({})
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean();
      return res.status(200).json({ logs });
    } catch (error) {
      console.error("[ClaimsController] Audit logs error:", error.message);
      return res.status(500).json({ message: "Unable to fetch audit logs" });
    }
  }
};

module.exports = claimsController;
