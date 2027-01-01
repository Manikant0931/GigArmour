const Policy = require("../models/Policy");
const User = require("../models/User");
const premiumEngine = require("./premiumEngine");
const { getCityByName } = require("../config/cities");

const findExistingPaymentPolicy = (razorpayOrderId, razorpayPaymentId) =>
  Policy.findOne({
    $or: [
      { razorpayOrderId },
      { razorpayPaymentId }
    ]
  });

const activatePaidPolicy = async ({ userId, order, payment }) => {
  const razorpayOrderId = order?.id;
  const razorpayPaymentId = payment?.id;
  if (!userId || !razorpayOrderId || !razorpayPaymentId) {
    throw new Error("Payment activation requires a user, order ID, and payment ID");
  }

  const existing = await findExistingPaymentPolicy(razorpayOrderId, razorpayPaymentId);
  if (existing) {
    return { policy: existing, alreadyActivated: true };
  }

  if (payment.order_id !== razorpayOrderId || payment.status !== "captured") {
    throw new Error("Payment does not match a captured Razorpay order");
  }

  const user = await User.findById(userId);
  if (!user) throw new Error("Payment order user was not found");
  if (order?.notes?.userId && order.notes.userId !== String(user._id)) {
    throw new Error("Payment order does not belong to this user");
  }

  const planName = String(order?.notes?.plan || "").toLowerCase();
  const riskProfile = await premiumEngine.calculateRiskProfile(user._id);
  const quote = await premiumEngine.calculatePremiumQuote(riskProfile, planName);
  const expectedAmount = quote.finalWeeklyPremium * 100;
  if (
    !order.amount ||
    order.amount !== expectedAmount ||
    (payment.amount && payment.amount !== order.amount)
  ) {
    throw new Error("Payment amount does not match the policy premium");
  }

  const now = new Date();
  let weekStartDate = new Date(now);
  weekStartDate.setHours(0, 0, 0, 0);
  const sameDayPolicy = await Policy.findOne({ userId: user._id, weekStartDate });
  if (
    sameDayPolicy &&
    sameDayPolicy.status === "active" &&
    sameDayPolicy.weekEndDate > now
  ) {
    const racedPolicy = await findExistingPaymentPolicy(razorpayOrderId, razorpayPaymentId);
    if (racedPolicy) return { policy: racedPolicy, alreadyActivated: true };
    throw new Error("You already have an active policy this week");
  }
  if (sameDayPolicy) weekStartDate = new Date(now);
  const weekEndDate = new Date(weekStartDate);
  weekEndDate.setDate(weekEndDate.getDate() + 7);

  try {
    const policy = await Policy.create({
      userId: user._id,
      idempotencyKey: `rzp:${razorpayPaymentId}`,
      weekStartDate,
      weekEndDate,
      premium: quote.finalWeeklyPremium,
      plan: planName,
      riskTier: getCityByName(user.city)?.riskTier || riskProfile?.riskTier,
      status: "active",
      autoRenew: true,
      renewalCount: 0,
      razorpayOrderId,
      razorpayPaymentId,
      paymentMethod: "razorpay",
      paymentStatus: "paid",
      coverageDetails: quote.coverageDetails
    });
    return { policy, alreadyActivated: false, quote };
  } catch (error) {
    if (error.code !== 11000) throw error;
    const racedPolicy = await findExistingPaymentPolicy(razorpayOrderId, razorpayPaymentId);
    if (racedPolicy) return { policy: racedPolicy, alreadyActivated: true };
    throw error;
  }
};

module.exports = { activatePaidPolicy };
