const mongoose = require("mongoose");
const Policy = require("../models/Policy");
const PolicyPlan = require("../models/PolicyPlan");
const RiskProfile = require("../models/RiskProfile");
const User = require("../models/User");
const premiumEngine = require("../services/premiumEngine");
const { getDefaultPlanKey, SILVER_TRIGGERS } = require("../config/policyPlans");

const policyController = {
  getMeta: async (req, res) => {
    try {
      const plans = await PolicyPlan.find({ isActive: true }).sort({ premiumMultiplier: 1 }).lean();
      const cities = Object.keys(premiumEngine.CITY_RISK_MAP || {}).sort();
      const platforms = User.schema.path("platform")?.enumValues || [];
      const defaultPlan = getDefaultPlanKey();
      const defaultCity =
        Object.entries(premiumEngine.CITY_RISK_MAP || {}).sort((a, b) => b[1] - a[1])[0]?.[0] ||
        cities[0] ||
        null;

      return res.status(200).json({
        cities,
        platforms,
        triggers: SILVER_TRIGGERS,
        plans,
        defaultCity,
        defaultPlan,
        baseWeeklyPremiumByTier: premiumEngine.BASE_WEEKLY_PREMIUM_BY_TIER
      });
    } catch (error) {
      console.error("Error fetching policy meta:", error);
      return res.status(500).json({ message: "Unable to fetch metadata" });
    }
  },

  getAvailablePlans: async (req, res) => {
    try {
      const plans = await PolicyPlan.find({ isActive: true }).sort({ name: 1 });
      console.log(`[PolicyController] Fetching available plans: ${plans.length} plans found`);
      return res.status(200).json({ plans });
    } catch (error) {
      console.error("Error fetching available plans:", error);
      return res.status(500).json({ message: "Unable to fetch available plans" });
    }
  },

  purchasePolicy: async (req, res) => {
    let session = null;
    let useTransaction = false;

    try {
      const hello = await mongoose.connection.db.admin().command({ hello: 1 });
      useTransaction = Boolean(hello.setName || hello.msg === "isdbgrid");
      if (useTransaction) {
        session = await mongoose.startSession();
        session.startTransaction();
      }

      const abortIfActive = async () => {
        if (useTransaction && session?.inTransaction()) {
          await session.abortTransaction();
        }
      };

      const user = req.user;
      if (!user) {
        await abortIfActive();
        return res.status(401).json({ message: "Unauthorized" });
      }

      const userId = user._id;
      const {
        city,
        pincode,
        platform,
        averageDailyDeliveries,
        workHoursPerDay,
        lat,
        lon,
        plan: planKey,
        idempotencyKey
      } = req.body;

      if (
        !city ||
        !pincode ||
        !platform ||
        averageDailyDeliveries === undefined ||
        workHoursPerDay === undefined ||
        !planKey
      ) {
        await abortIfActive();
        return res.status(400).json({
          message:
            "city, pincode, platform, averageDailyDeliveries, workHoursPerDay, plan required"
        });
      }

      if (lat === undefined || lon === undefined) {
        await abortIfActive();
        return res.status(400).json({ message: "Location permission required" });
      }

      // Idempotency: if a policy with this key already exists, return it
      if (idempotencyKey) {
        const existing = await Policy.findOne({ idempotencyKey }).session(session);
        if (existing) {
          await abortIfActive();
          return res.status(200).json({
            message: "Policy already exists for this request",
            policy: existing.toObject()
          });
        }
      }

      // Prevent duplicate active policies for the same week (atomic via unique index)
      const today = new Date();
      const weekStart = new Date(today);
      weekStart.setHours(0, 0, 0, 0);
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekEnd.getDate() + 7);

      const existingActive = await Policy.findOne({
        userId,
        status: "active",
        weekEndDate: { $gt: today }
      }).session(session);

      if (existingActive) {
        await abortIfActive();
        return res.status(400).json({
          message: "You already have an active policy this week"
        });
      }

      // Update user profile fields
      await User.findByIdAndUpdate(
        userId,
        {
          $set: {
            city,
            pincode,
            platform,
            averageDailyDeliveries: Number(averageDailyDeliveries),
            workHoursPerDay: Number(workHoursPerDay),
            location: { lat: Number(lat), lon: Number(lon) }
          }
        },
        session ? { session } : {}
      );

      // Calculate risk profile
      const riskProfile = await premiumEngine.calculateRiskProfile(userId);

      // Fetch plan from database (single source of truth)
      const selectedPlan = await PolicyPlan.findOne({
        name: String(planKey).toLowerCase(),
        isActive: true
      }).session(session);

      if (!selectedPlan) {
        await abortIfActive();
        return res.status(400).json({ message: "Invalid plan selection" });
      }

      // Calculate structured premium quote
      const quote = await premiumEngine.calculatePremiumQuote(riskProfile, selectedPlan.name);

      const premium = quote.finalWeeklyPremium;

      // Create the policy
      const policy = await Policy.create(
        [
          {
            userId,
            idempotencyKey: idempotencyKey || undefined,
            weekStartDate: weekStart,
            weekEndDate: weekEnd,
            premium,
            plan: selectedPlan.name,
            riskTier: riskProfile.riskTier,
            status: "active",
            autoRenew: true,
            renewalCount: 0,
            coverageDetails: quote.coverageDetails
          }
        ],
        session ? { session } : {}
      );

      if (useTransaction && session?.inTransaction()) {
        await session.commitTransaction();
      }

      console.log(
        `[PolicyController] ✓ Policy created: ${policy[0]._id}, plan: ${selectedPlan.name}, premium: ₹${premium}`
      );

      return res.status(201).json({
        message: "Policy purchased successfully",
        policy: policy[0].toObject(),
        quote
      });
    } catch (error) {
      if (useTransaction && session?.inTransaction()) {
        await session.abortTransaction();
      }
      console.error(`[PolicyController] ❌ Error: ${error.message}`);
      if (error.code === 11000) {
        return res.status(400).json({
          message: "You already have an active policy this week"
        });
      }
      return res.status(500).json({ message: "Unable to purchase policy" });
    } finally {
      if (session) {
        session.endSession();
      }
    }
  },

  getMyPolicies: async (req, res) => {
    try {
      const userId = req.user._id;

      const policies = await Policy.find({ userId }).sort({ createdAt: -1 });
      const today = new Date();

      const enrichedPolicies = policies.map((p) => {
        const obj = p.toObject();
        obj.isActive = obj.status === "active" && obj.weekEndDate > today;
        return obj;
      });

      return res.status(200).json({ policies: enrichedPolicies });
    } catch (error) {
      console.error("Error fetching policies:", error);
      return res.status(500).json({ message: "Unable to fetch policies" });
    }
  },

  getActivePolicy: async (req, res) => {
    try {
      const userId = req.user._id;

      const today = new Date();
      const policy = await Policy.findOne({
        userId,
        status: "active",
        weekEndDate: { $gt: today }
      }).sort({ weekEndDate: -1 });

      console.log(
        `[PolicyController] getActivePolicy for user ${userId}: ${
          policy ? `Found ${policy._id} (${policy.plan})` : "No active policy"
        }`
      );

      return res.status(200).json({ policy: policy || null });
    } catch (error) {
      console.error("Error fetching active policy:", error);
      return res.status(500).json({ message: "Unable to fetch active policy" });
    }
  },

  getActivePolicyCount: async (req, res) => {
    try {
      if (req.user.role !== "admin") {
        return res.status(403).json({ message: "Forbidden" });
      }

      const today = new Date();
      const count = await Policy.countDocuments({
        status: "active",
        weekEndDate: { $gt: today }
      });

      return res.status(200).json({ count });
    } catch (error) {
      return res.status(500).json({ message: "Unable to fetch active policy count" });
    }
  },

  estimatePremium: async (req, res) => {
    try {
      const { city, plan: planKey } = req.body;

      if (!city) {
        return res.status(400).json({ message: "City is required" });
      }

      const cityRiskFactor = premiumEngine.getCityRiskFactor(city);
      const riskScore = Math.round(cityRiskFactor * 100);
      const riskTier = premiumEngine.getRiskTierFromScore(riskScore);
      const baseWeeklyPremium = premiumEngine.getBaseWeeklyPremium(riskTier);

      const plan = planKey ? premiumEngine.getPlanByKey(String(planKey).toLowerCase()) : null;
      const planMultiplier = plan ? plan.premiumMultiplier : 1.0;

      const estimatedPremium = Math.round(baseWeeklyPremium * cityRiskFactor * planMultiplier);

      console.log(
        `[PolicyController] Estimated premium for ${city}: riskScore=${riskScore}, tier=${riskTier}, baseWeekly=₹${baseWeeklyPremium}, plan=${planKey || "none"}, final=₹${estimatedPremium}`
      );

      return res.status(200).json({
        city,
        riskScore,
        riskTier,
        baseWeeklyPremium,
        plan: planKey || null,
        planMultiplier,
        weeklyPremium: estimatedPremium
      });
    } catch (error) {
      console.error("Error estimating premium:", error);
      return res.status(500).json({ message: "Unable to estimate premium" });
    }
  }
};

module.exports = policyController;
