const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Policy = require("../models/Policy");
const User = require("../models/User");
const premiumEngine = require("../services/premiumEngine");
const { activatePaidPolicy } = require("../services/policyActivationService");

test("concurrent activation for one Razorpay order creates exactly one active policy", async () => {
  const originals = {
    findOne: Policy.findOne,
    create: Policy.create,
    findById: User.findById,
    calculateRiskProfile: premiumEngine.calculateRiskProfile,
    calculatePremiumQuote: premiumEngine.calculatePremiumQuote
  };
  const policies = [];
  const user = { _id: new mongoose.Types.ObjectId(), city: "Mumbai" };

  Policy.findOne = async (query) => {
    const match = policies.find((policy) => {
      if (query.$or) {
        return query.$or.some((condition) =>
          Object.entries(condition).every(([key, value]) => policy[key] === value)
        );
      }
      return (
        String(policy.userId) === String(query.userId) &&
        policy.weekStartDate?.getTime() === query.weekStartDate?.getTime()
      );
    });
    return match || null;
  };
  Policy.create = async (data) => {
    if (policies.some((policy) =>
      policy.razorpayPaymentId === data.razorpayPaymentId ||
      policy.razorpayOrderId === data.razorpayOrderId
    )) {
      const error = new Error("Duplicate Razorpay identifier");
      error.code = 11000;
      throw error;
    }
    const policy = { ...data, _id: new mongoose.Types.ObjectId(), toObject() { return { ...this }; } };
    policies.push(policy);
    return policy;
  };
  User.findById = async () => user;
  premiumEngine.calculateRiskProfile = async () => ({
    city: "Mumbai",
    riskTier: "high",
    locationRiskFactor: 0.85
  });
  premiumEngine.calculatePremiumQuote = async () => ({
    finalWeeklyPremium: 70,
    coverageDetails: {}
  });

  try {
    const payment = {
      id: "pay_test_1",
      order_id: "order_test_1",
      amount: 7000,
      status: "captured"
    };
    const order = {
      id: payment.order_id,
      amount: payment.amount,
      notes: { userId: String(user._id), plan: "silver" }
    };
    const results = await Promise.all([
      activatePaidPolicy({ userId: user._id, order, payment }),
      activatePaidPolicy({ userId: user._id, order, payment })
    ]);

    assert.equal(policies.length, 1);
    assert.equal(results[0].policy._id, results[1].policy._id);
    assert.equal(results.filter((result) => result.alreadyActivated).length, 1);
  } finally {
    Policy.findOne = originals.findOne;
    Policy.create = originals.create;
    User.findById = originals.findById;
    premiumEngine.calculateRiskProfile = originals.calculateRiskProfile;
    premiumEngine.calculatePremiumQuote = originals.calculatePremiumQuote;
  }
});
