const User = require("../models/User");
const Policy = require("../models/Policy");
const Claim = require("../models/Claim");
const Payout = require("../models/Payout");
const RiskProfile = require("../models/RiskProfile");
const LoginLog = require("../models/LoginLog");

const buildDaySeries = (days) => {
  const result = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(today);
    date.setDate(date.getDate() - i);
    const key = date.toISOString().slice(0, 10);
    const label = date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
    result.push({ key, label });
  }
  return result;
};

const getOverview = async () => {
    try {
      const now = new Date();
      const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      const fourteenDaysAgo = new Date(now);
      fourteenDaysAgo.setHours(0, 0, 0, 0);
      fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 13);

      const [
        totalUsers,
        totalRiders,
        totalAdmins,
        onboardedRiders,
        ridersWithPayout,
        newUsers7d,
        activeLogins24h,
        activeLogins7d,
        activePolicies,
        totalPolicies,
        razorpayPaidPolicies,
        revenueAgg,
        activePolicyUserIds,
        claimsByStatusAgg,
        claimsByTriggerAgg,
        totalClaimsCount,
        pendingAppealsCount,
        failedPayoutsCount,
        payoutTotalsAgg,
        usersByPlatformAgg,
        usersByCityAgg,
        policiesByPlanAgg,
        riskTiersAgg,
        signupsTrendAgg,
        revenueTrendAgg,
        claimsTrendAgg,
        loginsTrendAgg,
        recentLogins
      ] = await Promise.all([
        User.countDocuments({}),
        User.countDocuments({ role: "rider" }),
        User.countDocuments({ role: "admin" }),
        User.countDocuments({ role: "rider", isOnboarded: true }),
        User.countDocuments({
          role: "rider",
          isOnboarded: true,
          $or: [
            { upiId: { $ne: null, $exists: true } },
            {
              "bankDetails.accountNumber": { $ne: null, $exists: true },
              "bankDetails.ifscCode": { $ne: null, $exists: true }
            }
          ]
        }),
        User.countDocuments({ createdAt: { $gte: sevenDaysAgo } }),
        User.countDocuments({
          $or: [
            { lastLoginAt: { $gte: dayAgo } },
            { lastActiveAt: { $gte: dayAgo } }
          ]
        }),
        User.countDocuments({
          $or: [
            { lastLoginAt: { $gte: sevenDaysAgo } },
            { lastActiveAt: { $gte: sevenDaysAgo } }
          ]
        }),
        Policy.countDocuments({
          status: "active",
          paymentStatus: "paid",
          $or: [
            { razorpayPaymentId: { $exists: true, $nin: [null, ""] } },
            { paymentMethod: "manual_upi", manualUtr: { $exists: true, $nin: [null, ""] } }
          ],
          weekEndDate: { $gt: now }
        }),
        Policy.countDocuments({}),
        Policy.countDocuments({ paymentStatus: "paid" }),
        Policy.aggregate([
          {
            $group: {
              _id: null,
              totalPremiumRevenue: {
                $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$premium", 0] }
              },
              avgPremium: { $avg: "$premium" }
            }
          }
        ]),
        Policy.distinct("userId", {
          status: "active",
          paymentStatus: "paid",
          $or: [
            { razorpayPaymentId: { $exists: true, $nin: [null, ""] } },
            { paymentMethod: "manual_upi", manualUtr: { $exists: true, $nin: [null, ""] } }
          ],
          weekEndDate: { $gt: now }
        }),
        Claim.aggregate([
          {
            $group: {
              _id: "$status",
              count: { $sum: 1 },
              amount: { $sum: "$claimAmount" },
              paidAmount: { $sum: { $ifNull: ["$payoutBreakdown.paidAmount", 0] } }
            }
          }
        ]),
        Claim.aggregate([
          {
            $group: {
              _id: "$triggerType",
              count: { $sum: 1 },
              amount: { $sum: "$claimAmount" },
              avgFraudScore: { $avg: { $ifNull: ["$fraudRiskScore", 0] } }
            }
          },
          { $sort: { count: -1 } }
        ]),
        Claim.countDocuments({}),
        Claim.countDocuments({ "appeal.isAppealed": true, "appeal.decision": "pending" }),
        Payout.countDocuments({ status: "failed" }),
        Claim.aggregate([
          {
            $group: {
              _id: null,
              totalClaimedAmount: { $sum: "$claimAmount" },
              totalPaidOut: {
                $sum: {
                  $cond: [
                    { $eq: ["$status", "paid"] },
                    { $ifNull: ["$payoutBreakdown.paidAmount", "$claimAmount"] },
                    0
                  ]
                }
              },
              avgFraudScore: { $avg: { $ifNull: ["$fraudRiskScore", 0] } },
              avgClaimAmount: { $avg: "$claimAmount" }
            }
          }
        ]),
        User.aggregate([
          { $match: { role: "rider" } },
          {
            $group: {
              _id: { $ifNull: ["$platform", "Not Set"] },
              count: { $sum: 1 },
              avgDeliveries: { $avg: { $ifNull: ["$averageDailyDeliveries", 0] } },
              avgWorkHours: { $avg: { $ifNull: ["$workHoursPerDay", 0] } }
            }
          },
          { $sort: { count: -1 } }
        ]),
        User.aggregate([
          { $match: { role: "rider", city: { $exists: true, $nin: [null, ""] } } },
          {
            $lookup: {
              from: "policies",
              localField: "_id",
              foreignField: "userId",
              as: "policies"
            }
          },
          {
            $lookup: {
              from: "claims",
              localField: "_id",
              foreignField: "userId",
              as: "claims"
            }
          },
          {
            $group: {
              _id: "$city",
              riders: { $sum: 1 },
              activePolicies: {
                $sum: {
                  $size: {
                    $filter: {
                      input: "$policies",
                      as: "p",
                      cond: {
                        $and: [
                          { $eq: ["$$p.status", "active"] },
                          { $eq: ["$$p.paymentStatus", "paid"] },
                          {
                            $or: [
                              { $gt: [{ $strLenCP: { $ifNull: ["$$p.razorpayPaymentId", ""] } }, 0] },
                              {
                                $and: [
                                  { $eq: ["$$p.paymentMethod", "manual_upi"] },
                                  { $gt: [{ $strLenCP: { $ifNull: ["$$p.manualUtr", ""] } }, 0] }
                                ]
                              }
                            ]
                          },
                          { $gt: ["$$p.weekEndDate", now] }
                        ]
                      }
                    }
                  }
                }
              },
              revenue: {
                $sum: {
                  $reduce: {
                    input: "$policies",
                    initialValue: 0,
                    in: {
                      $add: [
                        "$$value",
                        {
                          $cond: [
                            { $eq: ["$$this.paymentStatus", "paid"] },
                            { $ifNull: ["$$this.premium", 0] },
                            0
                          ]
                        }
                      ]
                    }
                  }
                }
              },
              claims: { $sum: { $size: "$claims" } }
            }
          },
          { $sort: { riders: -1, revenue: -1 } },
          { $limit: 10 }
        ]),
        Policy.aggregate([
          {
            $group: {
              _id: "$plan",
              count: { $sum: 1 },
              activeCount: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $eq: ["$status", "active"] },
                        { $eq: ["$paymentStatus", "paid"] },
                        { $gt: ["$weekEndDate", now] }
                      ]
                    },
                    1,
                    0
                  ]
                }
              },
              revenue: {
                $sum: {
                  $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$premium", 0]
                }
              }
            }
          },
          { $sort: { revenue: -1 } }
        ]),
        RiskProfile.aggregate([
          {
            $group: {
              _id: "$riskTier",
              count: { $sum: 1 },
              avgScore: { $avg: "$riskScore" }
            }
          }
        ]),
        User.aggregate([
          { $match: { createdAt: { $gte: fourteenDaysAgo } } },
          {
            $group: {
              _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
              count: { $sum: 1 }
            }
          }
        ]),
        Policy.aggregate([
          { $match: { createdAt: { $gte: fourteenDaysAgo } } },
          {
            $group: {
              _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
              revenue: {
                $sum: {
                  $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$premium", 0]
                }
              },
              count: { $sum: 1 }
            }
          }
        ]),
        Claim.aggregate([
          { $match: { createdAt: { $gte: fourteenDaysAgo } } },
          {
            $group: {
              _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
              claims: { $sum: 1 },
              payouts: {
                $sum: {
                  $cond: [
                    { $eq: ["$status", "paid"] },
                    { $ifNull: ["$payoutBreakdown.paidAmount", "$claimAmount"] },
                    0
                  ]
                }
              }
            }
          }
        ]),
        LoginLog.aggregate([
          { $match: { createdAt: { $gte: fourteenDaysAgo } } },
          {
            $group: {
              _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
              logins: { $sum: 1 }
            }
          }
        ]),
        LoginLog.find({})
          .sort({ createdAt: -1 })
          .limit(8)
          .lean()
      ]);

      const totalPremiumRevenue = Math.round(revenueAgg[0]?.totalPremiumRevenue || 0);
      const avgPremium = Math.round(revenueAgg[0]?.avgPremium || 0);
      const totalPaidOut = Math.round(payoutTotalsAgg[0]?.totalPaidOut || 0);
      const totalClaimedAmount = Math.round(payoutTotalsAgg[0]?.totalClaimedAmount || 0);
      const avgFraudScore = Math.round((payoutTotalsAgg[0]?.avgFraudScore || 0) * 10) / 10;
      const avgClaimAmount = Math.round(payoutTotalsAgg[0]?.avgClaimAmount || 0);

      const statusMap = {};
      claimsByStatusAgg.forEach((s) => {
        statusMap[s._id] = s;
      });
      const pendingApprovalCount =
        (statusMap.pending_approval?.count || 0) + (statusMap.provisional?.count || 0);
      const pendingApprovalAmount = Math.round(
        (statusMap.pending_approval?.amount || 0) +
        (statusMap.provisional?.amount || 0) +
        (statusMap.held?.amount || 0) +
        (statusMap.under_review?.amount || 0)
      );
      const underReviewCount =
        (statusMap.under_review?.count || 0) + (statusMap.held?.count || 0);
      const approvedCount = statusMap.approved?.count || 0;
      const rejectedCount = statusMap.rejected?.count || 0;
      const paidCount = statusMap.paid?.count || 0;
      const adjudicated = approvedCount + paidCount + rejectedCount;

      const lossRatio =
        totalPremiumRevenue > 0
          ? Math.round((totalPaidOut / totalPremiumRevenue) * 1000) / 10
          : 0;
      const approvalRate =
        adjudicated > 0
          ? Math.round(((approvedCount + paidCount) / adjudicated) * 1000) / 10
          : 0;
      const policyConversionRate =
        onboardedRiders > 0
          ? Math.round((activePolicyUserIds.length / onboardedRiders) * 1000) / 10
          : 0;
      const payoutSetupRate =
        onboardedRiders > 0
          ? Math.round((ridersWithPayout / onboardedRiders) * 1000) / 10
          : 0;

      const days14 = buildDaySeries(14);
      const signupMap = Object.fromEntries(signupsTrendAgg.map((d) => [d._id, d.count]));
      const revMap = Object.fromEntries(revenueTrendAgg.map((d) => [d._id, d]));
      const claimMap = Object.fromEntries(claimsTrendAgg.map((d) => [d._id, d]));
      const loginMap = Object.fromEntries(loginsTrendAgg.map((d) => [d._id, d.logins]));

      const trend = days14.map((d) => ({
        date: d.label,
        signups: signupMap[d.key] || 0,
        logins: loginMap[d.key] || 0,
        revenue: Math.round(revMap[d.key]?.revenue || 0),
        policies: revMap[d.key]?.count || 0,
        claims: claimMap[d.key]?.claims || 0,
        payouts: Math.round(claimMap[d.key]?.payouts || 0)
      }));

      return {
        summary: {
          totalUsers,
          totalRiders,
          totalAdmins,
          onboardedRiders,
          pendingOnboarding: Math.max(0, totalRiders - onboardedRiders),
          newUsers7d,
          activeLogins24h,
          activeLogins7d,
          activePolicies,
          totalPolicies,
          razorpayPaidPolicies,
          totalPremiumRevenue,
          avgPremium,
          totalClaims: totalClaimsCount,
          totalClaimedAmount,
          totalPaidOut,
          avgClaimAmount,
          avgFraudScore,
          pendingApprovalCount,
          pendingApprovalAmount,
          underReviewCount,
          approvedCount,
          rejectedCount,
          paidCount,
          pendingAppealsCount,
          failedPayoutsCount,
          lossRatio,
          approvalRate,
          policyConversionRate,
          payoutSetupRate,
          ridersWithPayout
        },
        breakdowns: {
          usersByPlatform: usersByPlatformAgg.map((p) => ({
            platform: p._id || "Not Set",
            riders: p.count,
            avgDeliveries: Math.round((p.avgDeliveries || 0) * 10) / 10,
            avgWorkHours: Math.round((p.avgWorkHours || 0) * 10) / 10
          })),
          usersByCity: usersByCityAgg.map((c) => ({
            city: c._id,
            riders: c.riders,
            activePolicies: c.activePolicies,
            revenue: Math.round(c.revenue || 0),
            claims: c.claims
          })),
          policiesByPlan: policiesByPlanAgg.map((p) => ({
            plan: p._id || "unknown",
            count: p.count,
            activeCount: p.activeCount,
            revenue: Math.round(p.revenue || 0)
          })),
          riskTiers: ["low", "medium", "high"].map((tier) => {
            const match = riskTiersAgg.find((r) => r._id === tier);
            return {
              tier,
              count: match?.count || 0,
              avgScore: Math.round(match?.avgScore || 0)
            };
          }),
          claimsByStatus: [
            "pending_approval",
            "under_review",
            "approved",
            "paid",
            "rejected"
          ].map((status) => ({
            status,
            count: statusMap[status]?.count || 0,
            amount: Math.round(statusMap[status]?.amount || 0)
          })),
          claimsByTrigger: claimsByTriggerAgg.map((t) => ({
            triggerType: t._id,
            count: t.count,
            amount: Math.round(t.amount || 0),
            avgFraudScore: Math.round(t.avgFraudScore || 0)
          }))
        },
        trend,
        recentLogins
      };
    } catch (error) {
      throw error;
    }
  };

module.exports = { getOverview };
