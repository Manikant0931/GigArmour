const test = require("node:test");
const assert = require("node:assert/strict");

const PolicyPlan = require("../models/PolicyPlan");
const premiumEngine = require("../services/premiumEngine");

test("city-tier weekly premiums remain the Silver plan baseline", async () => {
  const originalFindOne = PolicyPlan.findOne;
  PolicyPlan.findOne = () => ({ lean: async () => null });

  try {
    const quotes = await Promise.all([
      premiumEngine.calculatePremiumQuote({ city: "Indore", riskTier: "low" }, "silver"),
      premiumEngine.calculatePremiumQuote({ city: "Bengaluru", riskTier: "medium" }, "silver"),
      premiumEngine.calculatePremiumQuote({ city: "Mumbai", riskTier: "high" }, "silver"),
      premiumEngine.calculatePremiumQuote({ city: "Mumbai", riskTier: "high" }, "bronze"),
      premiumEngine.calculatePremiumQuote({ city: "Mumbai", riskTier: "high" }, "diamond")
    ]);

    assert.deepEqual(quotes.map((quote) => quote.finalWeeklyPremium), [20, 40, 70, 35, 105]);
  } finally {
    PolicyPlan.findOne = originalFindOne;
  }
});
