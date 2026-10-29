const PolicyPlan = require("../models/PolicyPlan");
const { getAllPlans } = require("../config/policyPlans");

const seedPolicyPlans = async () => {
  try {
    const plans = getAllPlans();

    const results = [];
    for (const plan of plans) {
      const result = await PolicyPlan.findOneAndUpdate(
        { name: plan.name },
        {
          $set: {
            label: plan.label,
            description: plan.description,
            weeklyPrice: plan.weeklyPrice,
            premiumMultiplier: plan.premiumMultiplier,
            payoutMultiplier: plan.payoutMultiplier,
            coverageDetails: plan.coverageDetails,
            isActive: plan.isActive
          },
          $setOnInsert: {
            createdAt: new Date()
          }
        },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
      );
      results.push(result);
    }

    console.log(`[Migration] ✓ ${results.length} policy plans upserted`);
    return results;
  } catch (error) {
    console.error("[Migration] ❌ Error seeding policy plans:", error.message);
    throw error;
  }
};

module.exports = { seedPolicyPlans };
