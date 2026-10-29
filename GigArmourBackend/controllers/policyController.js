const mongoose = require("mongoose");
const crypto = require("crypto");
const Razorpay = require("razorpay");
const Policy = require("../models/Policy");
const PolicyPlan = require("../models/PolicyPlan");
const RiskProfile = require("../models/RiskProfile");
const User = require("../models/User");
const premiumEngine = require("../services/premiumEngine");
const { getDefaultPlanKey, SILVER_TRIGGERS } = require("../config/policyPlans");

let razorpayClient = null;
let razorpayClientSig = null;

const getRazorpayKeys = () => ({
  keyId: process.env.RAZORPAY_KEY_ID?.trim() || "",
  keySecret: process.env.RAZORPAY_KEY_SECRET?.trim() || ""
});

const getRazorpayClient = () => {
  const { keyId, keySecret } = getRazorpayKeys();
  if (!keyId || !keySecret) return null;
  const sig = `${keyId}:${keySecret}`;
  if (!razorpayClient || razorpayClientSig !== sig) {
    razorpayClient = new Razorpay({
      key_id: keyId,
      key_secret: keySecret
    });
    razorpayClientSig = sig;
  }
  return razorpayClient;
};

const verifiedActivePolicyQuery = (today, userId) => ({
  ...(userId ? { userId } : {}),
  status: "active",
  paymentStatus: "paid",
  razorpayPaymentId: { $exists: true, $nin: [null, ""] },
  weekEndDate: { $gt: today }
});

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

      const { keyId, keySecret } = getRazorpayKeys();
      const paymentGateway = {
        provider: "razorpay",
        configured: Boolean(keyId && keySecret),
        mode: !keyId || !keySecret
          ? "unconfigured"
          : keyId.startsWith("rzp_live_")
            ? "live"
            : "test"
      };

      return res.status(200).json({
        cities,
        platforms,
        triggers: SILVER_TRIGGERS,
        plans,
        defaultCity,
        defaultPlan,
        baseWeeklyPremiumByTier: premiumEngine.BASE_WEEKLY_PREMIUM_BY_TIER,
        paymentGateway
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

  createOrder: async (req, res) => {
    try {
      const user = req.user;
      if (!user) {
        return res.status(401).json({ message: "Unauthorized" });
      }

      const rzp = getRazorpayClient();
      if (!rzp) {
        return res.status(503).json({
          message: "Razorpay is not configured on the server"
        });
      }

      const {
        city,
        pincode,
        platform,
        averageDailyDeliveries,
        workHoursPerDay,
        lat,
        lon,
        plan: planKey
      } = req.body;

      if (
        !city ||
        !pincode ||
        !platform ||
        averageDailyDeliveries === undefined ||
        workHoursPerDay === undefined ||
        !planKey
      ) {
        return res.status(400).json({
          message: "Complete all rider & plan details before payment"
        });
      }

      if (lat === undefined || lon === undefined || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon))) {
        return res.status(400).json({ message: "Automatic location detection required" });
      }

      const deliveriesNum = Number(averageDailyDeliveries);
      const hoursNum = Number(workHoursPerDay);
      if (!Number.isFinite(deliveriesNum) || deliveriesNum <= 0 || !Number.isFinite(hoursNum) || hoursNum <= 0) {
        return res.status(400).json({
          message: "Daily deliveries and work hours must be positive numbers"
        });
      }

      const today = new Date();
      const existingActive = await Policy.findOne(verifiedActivePolicyQuery(today, user._id));

      if (existingActive) {
        return res.status(400).json({
          message: "You already have an active policy this week"
        });
      }

      await User.findByIdAndUpdate(user._id, {
        $set: {
          city,
          pincode,
          platform,
          averageDailyDeliveries: Number(averageDailyDeliveries),
          workHoursPerDay: Number(workHoursPerDay),
          location: { lat: Number(lat), lon: Number(lon) }
        }
      });

      const selectedPlan = await PolicyPlan.findOne({
        name: String(planKey).toLowerCase(),
        isActive: true
      });
      if (!selectedPlan) {
        return res.status(400).json({ message: "Invalid plan selection" });
      }

      const riskProfile = await premiumEngine.calculateRiskProfile(user._id);
      const quote = await premiumEngine.calculatePremiumQuote(riskProfile, selectedPlan.name);
      const premium = Math.max(1, Math.round(quote.finalWeeklyPremium));

      const { keyId } = getRazorpayKeys();
      const order = await rzp.orders.create({
        amount: premium * 100,
        currency: "INR",
        receipt: `ga_${String(user._id).slice(-6)}_${Date.now().toString().slice(-8)}`,
        notes: {
          userId: String(user._id),
          plan: selectedPlan.name,
          city,
          pincode
        }
      });

      return res.status(200).json({
        order: {
          id: order.id,
          amount: order.amount,
          currency: order.currency
        },
        keyId,
        premium,
        plan: {
          name: selectedPlan.name,
          label: selectedPlan.label
        },
        quote
      });
    } catch (error) {
      console.error("[PolicyController] createOrder error:", error.error || error.message);
      const description = error?.error?.description || error?.message || "Unable to initiate Razorpay payment";
      return res.status(error?.statusCode === 401 ? 502 : 500).json({
        message: description
      });
    }
  },

  verifyPayment: async (req, res) => {
    try {
      const user = req.user;
      if (!user) {
        return res.status(401).json({ message: "Unauthorized" });
      }

      const { keySecret } = getRazorpayKeys();
      const rzp = getRazorpayClient();
      if (!rzp || !keySecret) {
        return res.status(503).json({ message: "Razorpay is not configured on the server" });
      }

      const {
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature
      } = req.body || {};

      if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
        return res.status(400).json({ message: "Missing Razorpay payment confirmation fields" });
      }

      // Verify HMAC SHA256 signature using timing-safe comparison
      const expected = crypto
        .createHmac("sha256", keySecret)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest("hex");

      const sigValid =
        /^[a-f0-9]+$/i.test(razorpay_signature) &&
        razorpay_signature.length === expected.length &&
        crypto.timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(razorpay_signature, "hex"));

      if (!sigValid) {
        return res.status(400).json({ message: "Invalid payment signature" });
      }

      // Idempotency: return existing policy if this payment already activated one
      const existingByPayment = await Policy.findOne({
        razorpayPaymentId: razorpay_payment_id
      });
      if (existingByPayment) {
        return res.status(200).json({
          message: "Policy already activated for this payment",
          policy: existingByPayment.toObject()
        });
      }

      const [order, payment] = await Promise.all([
        rzp.orders.fetch(razorpay_order_id),
        rzp.payments.fetch(razorpay_payment_id)
      ]);
      if (order?.notes?.userId && order.notes.userId !== String(user._id)) {
        return res.status(403).json({ message: "Payment order does not belong to this user" });
      }
      if (payment?.order_id && payment.order_id !== razorpay_order_id) {
        return res.status(400).json({ message: "Payment does not match Razorpay order" });
      }
      if (payment?.status && !["captured", "authorized"].includes(payment.status)) {
        return res.status(402).json({ message: `Payment is not completed (status: ${payment.status})` });
      }

      const planName = String(order?.notes?.plan || req.body?.plan || "").toLowerCase();
      const selectedPlan = await PolicyPlan.findOne({ name: planName, isActive: true });
      if (!selectedPlan) {
        return res.status(400).json({ message: "Invalid plan associated with order" });
      }

      const riskProfile = await premiumEngine.calculateRiskProfile(user._id);
      const quote = await premiumEngine.calculatePremiumQuote(riskProfile, selectedPlan.name);
      const verifiedPremium = order?.amount ? Math.round(order.amount / 100) : quote.finalWeeklyPremium;

      const today = new Date();
      let weekStart = new Date(today);
      weekStart.setHours(0, 0, 0, 0);
      const sameDayPolicy = await Policy.findOne({
        userId: user._id,
        weekStartDate: weekStart
      }).lean();
      if (sameDayPolicy && sameDayPolicy.status === "active" && sameDayPolicy.weekEndDate > today) {
        return res.status(400).json({
          message: "You already have an active policy this week"
        });
      }
      if (sameDayPolicy) {
        // Avoid unique index collision with a cancelled/expired policy created earlier today
        weekStart = new Date(today);
      }
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekEnd.getDate() + 7);

      const policy = await Policy.create({
        userId: user._id,
        idempotencyKey: `rzp:${razorpay_payment_id}`,
        weekStartDate: weekStart,
        weekEndDate: weekEnd,
        premium: verifiedPremium,
        plan: selectedPlan.name,
        riskTier: riskProfile.riskTier,
        status: "active",
        autoRenew: true,
        renewalCount: 0,
        razorpayOrderId: razorpay_order_id,
        razorpayPaymentId: razorpay_payment_id,
        paymentStatus: "paid",
        coverageDetails: quote.coverageDetails
      });

      return res.status(201).json({
        message: "Payment verified & policy activated",
        policy: policy.toObject(),
        quote
      });
    } catch (error) {
      console.error("[PolicyController] verifyPayment error:", error.message);
      if (error.code === 11000) {
        return res.status(400).json({
          message: "You already have an active policy this week"
        });
      }
      return res.status(500).json({ message: "Unable to verify payment" });
    }
  },

  purchasePolicy: async (req, res) => {
    return res.status(402).json({
      message:
        "Direct free policy activation is disabled. Complete payment via Razorpay Checkout (/api/policies/create-order & /api/policies/verify-payment).",
      code: "PAYMENT_REQUIRED"
    });
  },

  getMyPolicies: async (req, res) => {
    try {
      const userId = req.user._id;

      const policies = await Policy.find({ userId }).sort({ createdAt: -1 });
      const today = new Date();

      const enrichedPolicies = policies.map((p) => {
        const obj = p.toObject();
        obj.isActive =
          obj.status === "active" &&
          obj.paymentStatus === "paid" &&
          Boolean(obj.razorpayPaymentId) &&
          obj.weekEndDate > today;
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
      const policy = await Policy.findOne(verifiedActivePolicyQuery(today, userId)).sort({
        weekEndDate: -1
      });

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
      const count = await Policy.countDocuments(verifiedActivePolicyQuery(today));

      return res.status(200).json({ count });
    } catch (error) {
      return res.status(500).json({ message: "Unable to fetch active policy count" });
    }
  },

  estimatePremium: async (req, res) => {
    try {
      const { city, plan: planKey } = req.body;
      const targetPlanKey = String(planKey || getDefaultPlanKey()).toLowerCase();
      const planDoc = await PolicyPlan.findOne({ name: targetPlanKey, isActive: true }).lean();
      const canonicalPlan = planDoc || premiumEngine.getPlanByKey(targetPlanKey);

      if (!canonicalPlan) {
        return res.status(400).json({ message: "Invalid plan selection" });
      }

      const resolvedCity = city || null;
      const cityRiskFactor = resolvedCity ? premiumEngine.getCityRiskFactor(resolvedCity) : 0.5;
      const riskScore = Math.round(cityRiskFactor * 100);
      const riskTier = premiumEngine.getRiskTierFromScore(riskScore);
      const weeklyPremium = Math.max(1, Math.round(canonicalPlan.weeklyPrice));

      return res.status(200).json({
        city: resolvedCity,
        riskScore,
        riskTier,
        baseWeeklyPremium: weeklyPremium,
        plan: canonicalPlan.name,
        planMultiplier: canonicalPlan.premiumMultiplier,
        weeklyPremium
      });
    } catch (error) {
      console.error("Error estimating premium:", error);
      return res.status(500).json({ message: "Unable to estimate premium" });
    }
  }
};

module.exports = policyController;
