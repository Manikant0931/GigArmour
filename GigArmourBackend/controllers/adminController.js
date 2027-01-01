const mongoose = require("mongoose");
const User = require("../models/User");
const Policy = require("../models/Policy");
const Claim = require("../models/Claim");
const Payout = require("../models/Payout");
const RiskProfile = require("../models/RiskProfile");
const LoginLog = require("../models/LoginLog");
const AdminAuditLog = require("../models/AdminAuditLog");
const { logAdminAction } = require("../services/auditLogService");
const adminAnalyticsService = require("../services/adminAnalyticsService");

const hasCompleteBank = (bank) =>
  Boolean(
    bank?.accountHolderName &&
      bank?.bankName &&
      bank?.accountNumber &&
      bank?.ifscCode
  );

const maskAccountNumber = (acct) => {
  if (!acct) return null;
  const s = String(acct);
  if (s.length <= 4) return s;
  return `••••${s.slice(-4)}`;
};

const sanitizeBank = (bank) =>
  hasCompleteBank(bank)
    ? {
        accountHolderName: bank.accountHolderName,
        bankName: bank.bankName,
        accountNumberMasked: maskAccountNumber(bank.accountNumber),
        ifscCode: bank.ifscCode
      }
    : null;

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const adminController = {
  /* -------- Complete Rider & Operations Analytics -------- */
  getOverview: async (_req, res) => {
    try {
      const overview = await adminAnalyticsService.getOverview();
      return res.status(200).json(overview);
    } catch (error) {
      console.error("[AdminController] getOverview error:", error.message);
      return res.status(500).json({ message: "Unable to load admin analytics" });
    }
  },

  /* -------- Complete Enriched User & Rider Directory -------- */
  listUsers: async (req, res) => {
    try {
      const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 25, 1), 100);
      const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
      const role = req.query.role || "all";
      const onboarding = req.query.onboarding || "all";
      const platform = req.query.platform || "all";
      const city = typeof req.query.city === "string" ? req.query.city.trim() : "";
      const hasActivePolicy = req.query.hasActivePolicy || "all";
      const sortBy = req.query.sortBy || "newest";
      const now = new Date();

      const match = {};
      if (role === "rider" || role === "admin") {
        match.role = role;
      }
      if (onboarding === "onboarded") {
        match.isOnboarded = true;
      } else if (onboarding === "pending") {
        match.isOnboarded = false;
      }
      if (platform !== "all") {
        match.platform = platform;
      }
      if (city) {
        match.city = { $regex: new RegExp(escapeRegex(city), "i") };
      }
      if (search) {
        const rx = new RegExp(escapeRegex(search), "i");
        match.$or = [
          { name: rx },
          { email: rx },
          { phone: rx },
          { city: rx },
          { pincode: rx },
          { platform: rx },
          { clerkId: rx }
        ];
      }

      const sortMap = {
        newest: { createdAt: -1 },
        last_login: { lastLoginAt: -1, lastActiveAt: -1, createdAt: -1 },
        highest_premium: { totalPremiumPaid: -1, createdAt: -1 },
        most_claims: { totalClaims: -1, createdAt: -1 },
        highest_paid: { totalPaidOut: -1, createdAt: -1 }
      };

      const pipeline = [
        { $match: match },
        {
          $lookup: {
            from: "policies",
            localField: "_id",
            foreignField: "userId",
            as: "policyDocs"
          }
        },
        {
          $lookup: {
            from: "claims",
            localField: "_id",
            foreignField: "userId",
            as: "claimDocs"
          }
        },
        {
          $lookup: {
            from: "riskprofiles",
            localField: "_id",
            foreignField: "userId",
            as: "riskDocs"
          }
        },
        {
          $addFields: {
            activePoliciesArr: {
              $filter: {
                input: "$policyDocs",
                as: "p",
                cond: {
                  $and: [
                    { $eq: ["$$p.status", "active"] },
                    { $eq: ["$$p.paymentStatus", "paid"] },
                    { $gt: [{ $strLenCP: { $ifNull: ["$$p.razorpayPaymentId", ""] } }, 0] },
                    { $gt: ["$$p.weekEndDate", now] }
                  ]
                }
              }
            },
            totalPolicies: { $size: "$policyDocs" },
            totalPremiumPaid: {
              $reduce: {
                input: "$policyDocs",
                initialValue: 0,
                in: { $add: ["$$value", { $ifNull: ["$$this.premium", 0] }] }
              }
            },
            razorpayPaymentsCount: {
              $size: {
                $filter: {
                  input: "$policyDocs",
                  as: "p",
                  cond: { $gt: [{ $strLenCP: { $ifNull: ["$$p.razorpayPaymentId", ""] } }, 0] }
                }
              }
            },
            totalClaims: { $size: "$claimDocs" },
            paidClaims: {
              $size: {
                $filter: { input: "$claimDocs", as: "c", cond: { $eq: ["$$c.status", "paid"] } }
              }
            },
            pendingClaims: {
              $size: {
                $filter: {
                  input: "$claimDocs",
                  as: "c",
                  cond: { $in: ["$$c.status", ["pending_approval", "approved"]] }
                }
              }
            },
            underReviewClaims: {
              $size: {
                $filter: { input: "$claimDocs", as: "c", cond: { $eq: ["$$c.status", "under_review"] } }
              }
            },
            rejectedClaims: {
              $size: {
                $filter: { input: "$claimDocs", as: "c", cond: { $eq: ["$$c.status", "rejected"] } }
              }
            },
            totalClaimedAmount: {
              $reduce: {
                input: "$claimDocs",
                initialValue: 0,
                in: { $add: ["$$value", { $ifNull: ["$$this.claimAmount", 0] }] }
              }
            },
            totalPaidOut: {
              $reduce: {
                input: "$claimDocs",
                initialValue: 0,
                in: {
                  $cond: [
                    { $eq: ["$$this.status", "paid"] },
                    { $add: ["$$value", { $ifNull: ["$$this.payoutBreakdown.paidAmount", "$$this.claimAmount"] }] },
                    "$$value"
                  ]
                }
              }
            },
            avgFraudScore: { $ifNull: [{ $avg: "$claimDocs.fraudRiskScore" }, 0] },
            riskProfileDoc: { $arrayElemAt: ["$riskDocs", 0] }
          }
        },
        {
          $addFields: {
            hasActivePolicy: { $gt: [{ $size: "$activePoliciesArr" }, 0] },
            activePolicyDoc: { $arrayElemAt: ["$activePoliciesArr", 0] }
          }
        }
      ];

      if (hasActivePolicy === "yes") {
        pipeline.push({ $match: { hasActivePolicy: true } });
      } else if (hasActivePolicy === "no") {
        pipeline.push({ $match: { hasActivePolicy: false } });
      }

      pipeline.push({ $sort: sortMap[sortBy] || sortMap.newest });

      const facetResult = await User.aggregate([
        ...pipeline,
        {
          $facet: {
            rows: [
              { $skip: (page - 1) * limit },
              { $limit: limit },
              {
                $project: {
                  policyDocs: 0,
                  claimDocs: 0,
                  riskDocs: 0,
                  activePoliciesArr: 0,
                  lastSessionId: 0
                }
              }
            ],
            totalCount: [{ $count: "count" }]
          }
        }
      ]);

      const rawRows = facetResult[0]?.rows || [];
      const total = facetResult[0]?.totalCount?.[0]?.count || 0;

      const users = rawRows.map((u) => ({
        _id: u._id,
        clerkId: u.clerkId,
        name: u.name || "Unnamed User",
        email: u.email || null,
        phone: u.phone || null,
        avatarUrl: u.avatarUrl || null,
        role: u.role,
        isOnboarded: Boolean(u.isOnboarded),
        authProvider: u.authProvider || null,
        createdAt: u.createdAt,
        lastLoginAt: u.lastLoginAt || u.clerkLastSignInAt || null,
        lastActiveAt: u.lastActiveAt || null,
        loginCount: u.loginCount || 0,
        lastLoginIp: u.lastLoginIp || null,
        lastUserAgent: u.lastUserAgent || null,
        city: u.city || null,
        pincode: u.pincode || null,
        platform: u.platform || null,
        averageDailyDeliveries: u.averageDailyDeliveries ?? null,
        workHoursPerDay: u.workHoursPerDay ?? null,
        location: u.location || null,
        preferredPayoutMethod: u.preferredPayoutMethod || "upi",
        upiId: u.upiId || null,
        bankDetails: sanitizeBank(u.bankDetails),
        riskProfile: u.riskProfileDoc
          ? {
              riskScore: u.riskProfileDoc.riskScore,
              riskTier: u.riskProfileDoc.riskTier,
              locationRiskFactor: u.riskProfileDoc.locationRiskFactor,
              weeklyPremium: u.riskProfileDoc.weeklyPremium
            }
          : null,
        hasActivePolicy: Boolean(u.hasActivePolicy),
        activePolicy: u.activePolicyDoc
          ? {
              _id: u.activePolicyDoc._id,
              plan: u.activePolicyDoc.plan,
              premium: u.activePolicyDoc.premium,
              riskTier: u.activePolicyDoc.riskTier,
              weekStartDate: u.activePolicyDoc.weekStartDate,
              weekEndDate: u.activePolicyDoc.weekEndDate,
              razorpayPaymentId: u.activePolicyDoc.razorpayPaymentId || null,
              paymentStatus: u.activePolicyDoc.paymentStatus || "pending"
            }
          : null,
        stats: {
          totalPolicies: u.totalPolicies || 0,
          totalPremiumPaid: Math.round(u.totalPremiumPaid || 0),
          razorpayPaymentsCount: u.razorpayPaymentsCount || 0,
          totalClaims: u.totalClaims || 0,
          paidClaims: u.paidClaims || 0,
          pendingClaims: u.pendingClaims || 0,
          underReviewClaims: u.underReviewClaims || 0,
          rejectedClaims: u.rejectedClaims || 0,
          totalClaimedAmount: Math.round(u.totalClaimedAmount || 0),
          totalPaidOut: Math.round(u.totalPaidOut || 0),
          avgFraudScore: Math.round((u.avgFraudScore || 0) * 10) / 10
        }
      }));

      return res.status(200).json({
        users,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit)
        }
      });
    } catch (error) {
      console.error("[AdminController] listUsers error:", error.message);
      return res.status(500).json({ message: "Unable to load users" });
    }
  },

  updateUserRole: async (req, res) => {
    try {
      const { userId } = req.params;
      if (!mongoose.Types.ObjectId.isValid(userId)) {
        return res.status(400).json({ message: "Invalid user ID" });
      }

      const { role } = req.body;
      if (!role || !["rider", "admin"].includes(role)) {
        return res.status(400).json({
          message: "Valid role (rider or admin) is required"
        });
      }

      const user = await User.findById(userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      const previousRole = user.role;
      if (previousRole === role) {
        return res.status(409).json({
          message: `User already has role '${role}'`,
          code: "ROLE_UNCHANGED"
        });
      }

      if (previousRole === "admin" && role === "rider") {
        const adminCount = await User.countDocuments({ role: "admin" });
        if (adminCount <= 1) {
          return res.status(400).json({
            message: "Cannot remove the last remaining administrator"
          });
        }
      }

      user.role = role;
      await user.save();
      await logAdminAction({
        req,
        action: "USER_ROLE_UPDATED",
        targetType: "user",
        targetId: userId.toString(),
        previousState: { role: previousRole },
        newState: { role },
        note: `Updated user ${user.email} role from ${previousRole} to ${role}`,
        metadata: { userId, previousRole, newRole: role }
      });

      return res.status(200).json({
        message: `User role updated to ${role}`,
        user: { _id: user._id, name: user.name, email: user.email, role: user.role }
      });
    } catch (error) {
      console.error("[AdminController] Role update error:", error.message);
      return res.status(500).json({ message: "Unable to update user role" });
    }
  },

  /* -------- Deep Single-User / Rider Dossier -------- */
  getUserDetail: async (req, res) => {
    try {
      const { userId } = req.params;
      if (!mongoose.Types.ObjectId.isValid(userId)) {
        return res.status(400).json({ message: "Invalid user ID" });
      }

      const user = await User.findById(userId).lean();
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      const [riskProfile, policies, claims, payouts, loginLogs, auditLogs] = await Promise.all([
        RiskProfile.findOne({ userId: user._id }).lean(),
        Policy.find({ userId: user._id }).sort({ createdAt: -1 }).lean(),
        Claim.find({ userId: user._id }).sort({ createdAt: -1 }).lean(),
        Payout.find({ userId: user._id }).sort({ createdAt: -1 }).lean(),
        LoginLog.find({ userId: user._id }).sort({ createdAt: -1 }).limit(30).lean(),
        AdminAuditLog.find({ targetType: "user", targetId: String(user._id) })
          .sort({ createdAt: -1 })
          .limit(20)
          .lean()
      ]);

      const now = new Date();
      const totalPremiumPaid = policies.reduce((sum, p) => sum + (p.premium || 0), 0);
      const totalPaidOut = claims
        .filter((c) => c.status === "paid")
        .reduce((sum, c) => sum + (c.payoutBreakdown?.paidAmount || c.claimAmount || 0), 0);
      const totalClaimedAmount = claims.reduce((sum, c) => sum + (c.claimAmount || 0), 0);

      return res.status(200).json({
        user: {
          ...user,
          bankDetails: hasCompleteBank(user.bankDetails)
            ? {
                accountHolderName: user.bankDetails.accountHolderName,
                bankName: user.bankDetails.bankName,
                accountNumber: user.bankDetails.accountNumber,
                accountNumberMasked: maskAccountNumber(user.bankDetails.accountNumber),
                ifscCode: user.bankDetails.ifscCode
              }
            : null
        },
        riskProfile: riskProfile || null,
        summary: {
          hasActivePolicy: policies.some((p) => p.status === "active" && p.weekEndDate > now),
          totalPolicies: policies.length,
          totalPremiumPaid: Math.round(totalPremiumPaid),
          totalClaims: claims.length,
          paidClaims: claims.filter((c) => c.status === "paid").length,
          rejectedClaims: claims.filter((c) => c.status === "rejected").length,
          totalClaimedAmount: Math.round(totalClaimedAmount),
          totalPaidOut: Math.round(totalPaidOut)
        },
        policies,
        claims,
        payouts,
        loginLogs,
        auditLogs
      });
    } catch (error) {
      console.error("[AdminController] getUserDetail error:", error.message);
      return res.status(500).json({ message: "Unable to load user details" });
    }
  },

  /* -------- Login Activity Feed -------- */
  listLoginLogs: async (req, res) => {
    try {
      const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 30, 1), 100);
      const role = req.query.role || "all";
      const search = typeof req.query.search === "string" ? req.query.search.trim() : "";

      const filter = {};
      if (role === "rider" || role === "admin") {
        filter.role = role;
      }
      if (search) {
        const rx = new RegExp(escapeRegex(search), "i");
        filter.$or = [
          { name: rx },
          { email: rx },
          { ipAddress: rx },
          { deviceSummary: rx },
          { authProvider: rx }
        ];
      }

      const [logs, total] = await Promise.all([
        LoginLog.find(filter)
          .populate("userId", "name email avatarUrl role city platform isOnboarded")
          .sort({ createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        LoginLog.countDocuments(filter)
      ]);

      return res.status(200).json({
        logs,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit)
        }
      });
    } catch (error) {
      console.error("[AdminController] listLoginLogs error:", error.message);
      return res.status(500).json({ message: "Unable to load login activity" });
    }
  },

  /* -------- Policies & Razorpay Payments Ledger -------- */
  listPolicies: async (req, res) => {
    try {
      const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 25, 1), 100);
      const plan = req.query.plan || "all";
      const status = req.query.status || "all";
      const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
      const now = new Date();

      const andClauses = [];
      if (["bronze", "silver", "diamond"].includes(plan)) {
        andClauses.push({ plan });
      }
      if (status === "active") {
        andClauses.push({
          status: "active",
          paymentStatus: "paid",
          $or: [
            { razorpayPaymentId: { $exists: true, $nin: [null, ""] } },
            { paymentMethod: "manual_upi", manualUtr: { $exists: true, $nin: [null, ""] } }
          ],
          weekEndDate: { $gt: now }
        });
      } else if (status === "pending_verification") {
        andClauses.push({ status: "pending_verification", paymentMethod: "manual_upi" });
      } else if (status === "expired") {
        andClauses.push({ $or: [{ status: "expired" }, { weekEndDate: { $lte: now } }] });
      } else if (status === "cancelled") {
        andClauses.push({ status: "cancelled" });
      } else if (status === "rejected") {
        andClauses.push({ status: "rejected" });
      }

      if (search) {
        const rx = new RegExp(escapeRegex(search), "i");
        const matchedUsers = await User.find({
          $or: [{ name: rx }, { email: rx }, { city: rx }, { phone: rx }]
        })
          .select("_id")
          .lean();
        andClauses.push({
          $or: [
            { razorpayOrderId: rx },
            { razorpayPaymentId: rx },
            { manualUtr: rx },
            ...(matchedUsers.length > 0 ? [{ userId: { $in: matchedUsers.map((u) => u._id) } }] : [])
          ]
        });
      }
      const filter = andClauses.length > 0 ? { $and: andClauses } : {};

      const [policies, total, summaryAgg] = await Promise.all([
        Policy.find(filter)
          .populate("userId", "name email phone city platform role upiId")
          .sort({ createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        Policy.countDocuments(filter),
        Policy.aggregate([
          {
            $group: {
              _id: null,
              totalRevenue: {
                $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$premium", 0] }
              },
              totalPolicies: { $sum: 1 },
              activePolicies: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $eq: ["$status", "active"] },
                        { $eq: ["$paymentStatus", "paid"] },
                        {
                          $or: [
                            { $gt: [{ $strLenCP: { $ifNull: ["$razorpayPaymentId", ""] } }, 0] },
                            {
                              $and: [
                                { $eq: ["$paymentMethod", "manual_upi"] },
                                { $gt: [{ $strLenCP: { $ifNull: ["$manualUtr", ""] } }, 0] }
                              ]
                            }
                          ]
                        },
                        { $gt: ["$weekEndDate", now] }
                      ]
                    },
                    1,
                    0
                  ]
                }
              },
              verifiedPayments: {
                $sum: {
                  $cond: [{ $eq: ["$paymentStatus", "paid"] }, 1, 0]
                }
              }
            }
          }
        ])
      ]);

      return res.status(200).json({
        policies: policies.map((p) => ({
          ...p,
          isCurrentlyActive:
            p.status === "active" &&
            p.paymentStatus === "paid" &&
            Boolean(p.razorpayPaymentId || (p.paymentMethod === "manual_upi" && p.manualUtr)) &&
            p.weekEndDate > now
        })),
        summary: summaryAgg[0] || {
          totalRevenue: 0,
          totalPolicies: 0,
          activePolicies: 0,
          verifiedPayments: 0
        },
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit)
        }
      });
    } catch (error) {
      console.error("[AdminController] listPolicies error:", error.message);
      return res.status(500).json({ message: "Unable to load policies" });
    }
  }
};

module.exports = adminController;
