const test = require("node:test");
const assert = require("node:assert/strict");

const { getManualPayoutLimit } = require("../services/payoutService");

const moderateClaim = (overrides = {}) => ({
  claimAmount: 1000,
  fraudRiskScore: 45,
  fundApproval: { approvedAmount: 1000 },
  payoutBreakdown: {
    paidAmount: 0,
    instantAmount: 700,
    pendingAmount: 300,
    pendingReleaseAt: new Date("2030-01-02T00:00:00.000Z")
  },
  ...overrides
});

test("moderate-risk manual payout is capped at 70% until its release time", () => {
  const now = new Date("2030-01-01T12:00:00.000Z");
  assert.equal(getManualPayoutLimit(moderateClaim(), now).payableNow, 700);
  assert.equal(
    getManualPayoutLimit(
      moderateClaim({ payoutBreakdown: { ...moderateClaim().payoutBreakdown, paidAmount: 700 } }),
      now
    ).payableNow,
    0
  );
  assert.equal(
    getManualPayoutLimit(
      moderateClaim({ payoutBreakdown: { ...moderateClaim().payoutBreakdown, paidAmount: 700 } }),
      new Date("2030-01-03T00:00:00.000Z")
    ).payableNow,
    300
  );
  assert.equal(
    getManualPayoutLimit(moderateClaim(), new Date("2030-01-03T00:00:00.000Z")).payableNow,
    1000
  );
});
