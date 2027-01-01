const mongoose = require("mongoose");
const crypto = require("crypto");
const Razorpay = require("razorpay");
const Policy = require("../models/Policy");
const PolicyPlan = require("../models/PolicyPlan");
const RiskProfile = require("../models/RiskProfile");
const User = require("../models/User");
const premiumEngine = require("../services/premiumEngine");
const { getDefaultPlanKey, SILVER_TRIGGERS } = require("../config/policyPlans");
const { CITIES, getCityByName, isLocationInsideCity } = require("../config/cities");
const { logAdminAction } = require("../services/auditLogService");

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
  $or: [
    { razorpayPaymentId: { $exists: true, $nin: [null, ""] } },
    { paymentMethod: "manual_upi", manualUtr: { $exists: true, $nin: [null, ""] } }
  ],
  weekEndDate: { $gt: today }
});

const hasVerifiedPayment = (policy) =>
  Boolean(
    policy.razorpayPaymentId ||
      (policy.paymentMethod === "manual_upi" && policy.manualUtr)
  );

const policyController = {
  getMeta: async (req, res) => {
    try {
      const plans = await PolicyPlan.find({ isActive: true }).sort({ premiumMultiplier: 1 }).lean();
      const cities = CITIES.map((city) => ({
        cityId: city.cityId,
        name: city.name,
        state: city.state,
        coordinates: city.coordinates,
        geofenceRadiusKm: city.geofenceRadiusKm,
        riskTier: city.riskTier,
        weeklyPremiumInr: city.weeklyPremiumInr,
        primaryHazards: city.primaryHazards
      }));
      const platforms = User.schema.path("platform")?.enumValues || [];
      const defaultPlan = getDefaultPlanKey();
      const defaultCity = CITIES.find((city) => city.name === "Mumbai")?.name || cities[0]?.name || null;

      const { keyId, keySecret } = getRazorpayKeys();
      const paymentGateway = {
        provider: "razorpay",
        configured: Boolean(keyId && keySecret),
        manualUpiId: process.env.PILOT_UPI_ID?.trim() || "",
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

      const canonicalCity = getCityByName(city);
      if (
        !canonicalCity ||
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
      if (!isLocationInsideCity(canonicalCity.name, Number(lat), Number(lon))) {
        return res.status(400).json({
          message: `Location is outside the ${canonicalCity.geofenceRadiusKm} km geofence for ${canonicalCity.name}`
        });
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

      const pendingManualPolicy = await Policy.findOne({
        userId: user._id,
        status: "pending_verification",
        paymentMethod: "manual_upi"
      });
      if (pendingManualPolicy) {
        return res.status(409).json({
          message: "A manual UPI payment is already awaiting verification"
        });
      }

      await User.findByIdAndUpdate(user._id, {
        $set: {
          city: canonicalCity.name,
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
        userId: user._id,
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
      if (order?.notes?.userId !== String(user._id)) {
        return res.status(403).json({ message: "Payment order does not belong to this user" });
      }
      if (payment?.order_id !== razorpay_order_id) {
        return res.status(400).json({ message: "Payment does not match Razorpay order" });
      }
      if (payment?.status !== "captured") {
        return res.status(402).json({
          message: `Payment is not captured (status: ${payment?.status || "unknown"})`
        });
      }

      const planName = String(order?.notes?.plan || req.body?.plan || "").toLowerCase();
      const selectedPlan = await PolicyPlan.findOne({ name: planName, isActive: true });
      if (!selectedPlan) {
        return res.status(400).json({ message: "Invalid plan associated with order" });
      }

      const riskProfile = await premiumEngine.calculateRiskProfile(user._id);
      const quote = await premiumEngine.calculatePremiumQuote(riskProfile, selectedPlan.name);
      const verifiedPremium = order?.amount ? Math.round(order.amount / 100) : quote.finalWeeklyPremium;
      if (
        !order?.amount ||
        order.amount !== quote.finalWeeklyPremium * 100 ||
        (payment?.amount && payment.amount !== order.amount)
      ) {
        return res.status(400).json({
          message: "Payment amount does not match the policy premium"
        });
      }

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
        riskTier: getCityByName(user.city)?.riskTier || riskProfile.riskTier,
        status: "active",
        autoRenew: true,
        renewalCount: 0,
        razorpayOrderId: razorpay_order_id,
        razorpayPaymentId: razorpay_payment_id,
        paymentMethod: "razorpay",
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

  submitManualPayment: async (req, res) => {
    try {
      const user = req.user;
      const merchantUpiId = process.env.PILOT_UPI_ID?.trim();
      if (!merchantUpiId) {
        return res.status(503).json({
          message: "Manual UPI payments are not configured on the server"
        });
      }

      const planKey = String(req.body?.plan || "").toLowerCase();
      const utr = String(req.body?.utr || "").trim().toUpperCase();
      if (!/^[A-Z0-9-]{4,80}$/.test(utr)) {
        return res.status(400).json({ message: "Enter a valid UTR / transaction reference" });
      }

      const selectedPlan = await PolicyPlan.findOne({ name: planKey, isActive: true });
      if (!selectedPlan) {
        return res.status(400).json({ message: "Invalid plan selection" });
      }
      const canonicalCity = getCityByName(user.city);
      if (!canonicalCity) {
        return res.status(400).json({ message: "Select a supported city before payment" });
      }
      if (
        user.location?.lat == null ||
        user.location?.lon == null ||
        !isLocationInsideCity(canonicalCity.name, Number(user.location.lat), Number(user.location.lon))
      ) {
        return res.status(400).json({
          message: `Your saved location must be within ${canonicalCity.geofenceRadiusKm} km of ${canonicalCity.name}`
        });
      }

      const today = new Date();
      if (await Policy.findOne(verifiedActivePolicyQuery(today, user._id))) {
        return res.status(409).json({ message: "You already have an active policy this week" });
      }

      const existingUtr = await Policy.findOne({ manualUtr: utr });
      if (existingUtr) {
        if (String(existingUtr.userId) === String(user._id)) {
          return res.status(200).json({
            message: "This UTR is already submitted",
            policy: existingUtr.toObject()
          });
        }
        return res.status(409).json({ message: "This transaction reference has already been used" });
      }

      const pendingPolicy = await Policy.findOne({
        userId: user._id,
        status: "pending_verification",
        paymentMethod: "manual_upi"
      });
      if (pendingPolicy) {
        return res.status(409).json({
          message: "A manual payment is already awaiting review",
          policyId: pendingPolicy._id
        });
      }

      const riskProfile = await premiumEngine.calculateRiskProfile(user._id);
      const quote = await premiumEngine.calculatePremiumQuote(riskProfile, selectedPlan.name);
      const weekStartDate = new Date();
      const weekEndDate = new Date(weekStartDate);
      weekEndDate.setDate(weekEndDate.getDate() + 7);
      const policy = await Policy.create({
        userId: user._id,
        idempotencyKey: `manual-upi:${utr}`,
        weekStartDate,
        weekEndDate,
        premium: quote.finalWeeklyPremium,
        plan: selectedPlan.name,
        riskTier: canonicalCity.riskTier,
        status: "pending_verification",
        paymentMethod: "manual_upi",
        manualUtr: utr,
        paymentStatus: "pending",
        autoRenew: false,
        renewalCount: 0,
        coverageDetails: quote.coverageDetails
      });

      return res.status(201).json({
        message: "Payment submitted for admin verification",
        merchantUpiId,
        policy: policy.toObject(),
        quote
      });
    } catch (error) {
      console.error("[PolicyController] submitManualPayment error:", error.message);
      if (error.code === 11000) {
        if (error.keyPattern?.manualUtr) {
          return res.status(409).json({ message: "This transaction reference has already been used" });
        }
        return res.status(409).json({ message: "A manual payment is already awaiting review" });
      }
      return res.status(500).json({ message: "Unable to submit manual payment" });
    }
  },

  reviewManualPayment: async (req, res) => {
    try {
      const { policyId } = req.params;
      if (!mongoose.Types.ObjectId.isValid(policyId)) {
        return res.status(400).json({ message: "Invalid policy ID" });
      }
      const decision = String(req.body?.decision || "");
      const reason = String(req.body?.reason || "").trim();
      if (!["approved", "rejected"].includes(decision)) {
        return res.status(400).json({ message: "Decision must be approved or rejected" });
      }
      if (decision === "rejected" && reason.length < 5) {
        return res.status(400).json({ message: "Enter a rejection reason (minimum 5 characters)" });
      }

      const policy = await Policy.findById(policyId);
      if (!policy) return res.status(404).json({ message: "Policy not found" });
      if (policy.paymentMethod !== "manual_upi" || policy.status !== "pending_verification") {
        return res.status(409).json({ message: "This policy is not awaiting manual payment review" });
      }

      const now = new Date();
      const previousStatus = policy.status;
      policy.paymentReviewedBy = req.user._id;
      policy.paymentReviewedAt = now;
      if (decision === "approved") {
        if (await Policy.findOne(verifiedActivePolicyQuery(now, policy.userId))) {
          return res.status(409).json({ message: "Rider already has an active policy" });
        }
        policy.status = "active";
        policy.paymentStatus = "paid";
        policy.paymentRejectionReason = "";
        policy.weekStartDate = now;
        policy.weekEndDate = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      } else {
        policy.status = "rejected";
        policy.paymentStatus = "rejected";
        policy.paymentRejectionReason = reason;
      }
      await policy.save();
      await logAdminAction({
        req,
        action: decision === "approved" ? "POLICY_PAYMENT_APPROVED" : "POLICY_PAYMENT_REJECTED",
        targetType: "policy",
        targetId: policy._id.toString(),
        previousState: { status: previousStatus },
        newState: { status: policy.status, paymentStatus: policy.paymentStatus },
        note: decision === "rejected" ? reason : "Manual UPI reference verified"
      });

      return res.status(200).json({
        message: decision === "approved" ? "Payment approved; 7-day coverage is active" : "Payment rejected",
        policy: policy.toObject()
      });
    } catch (error) {
      console.error("[PolicyController] reviewManualPayment error:", error.message);
      return res.status(500).json({ message: "Unable to review manual payment" });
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
          hasVerifiedPayment(obj) &&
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

      const resolvedCity = getCityByName(city || "Mumbai");
      if (!resolvedCity) {
        return res.status(400).json({ message: "Select a supported city" });
      }
      const cityRiskFactor = premiumEngine.getCityRiskFactor(resolvedCity.name);
      const riskScore = Math.round(cityRiskFactor * 100);
      const riskTier = resolvedCity.riskTier;
      const baseWeeklyPremium = resolvedCity.weeklyPremiumInr;
      const weeklyPremium = Math.max(
        1,
        Math.round(baseWeeklyPremium * (planDoc?.premiumMultiplier ?? canonicalPlan.premiumMultiplier))
      );

      return res.status(200).json({
        city: resolvedCity.name,
        riskScore,
        riskTier,
        baseWeeklyPremium,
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
