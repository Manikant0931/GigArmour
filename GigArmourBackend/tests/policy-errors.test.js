const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const {
  getCityByName,
  findNearestCity,
  findCityContainingLocation,
  formatUnsupportedCityMessage,
  formatOutsideGeofenceMessage
} = require("../config/cities");
const Policy = require("../models/Policy");
const PolicyPlan = require("../models/PolicyPlan");
const User = require("../models/User");
const Claim = require("../models/Claim");
const policyController = require("../controllers/policyController");
const authController = require("../controllers/authController");
const claimsController = require("../controllers/claimsController");
const weatherController = require("../controllers/weatherController");

const makeRes = () => {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
  return res;
};

const withRazorpayEnv = async (fn) => {
  const prevId = process.env.RAZORPAY_KEY_ID;
  const prevSecret = process.env.RAZORPAY_KEY_SECRET;
  const prevUpi = process.env.PILOT_UPI_ID;
  process.env.RAZORPAY_KEY_ID = "rzp_test_unit123";
  process.env.RAZORPAY_KEY_SECRET = "secret_unit123";
  process.env.PILOT_UPI_ID = "pilot@upi";
  try {
    await fn();
  } finally {
    if (prevId === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = prevId;
    if (prevSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = prevSecret;
    if (prevUpi === undefined) delete process.env.PILOT_UPI_ID;
    else process.env.PILOT_UPI_ID = prevUpi;
  }
};

test("city helpers resolve aliases, nearest city, and format logical errors", () => {
  assert.equal(getCityByName("Bangalore")?.name, "Bengaluru");
  assert.equal(getCityByName("New Delhi")?.name, "Delhi");
  assert.equal(getCityByName("Gurgaon")?.name, "Gurugram");
  assert.equal(getCityByName("Trivandrum")?.name, "Thiruvananthapuram");
  assert.equal(getCityByName("Mysore")?.name, "Mysuru");
  assert.equal(getCityByName("Vizag")?.name, "Visakhapatnam");
  assert.equal(getCityByName("  greater   mumbai ")?.name, "Mumbai");
  assert.equal(getCityByName("Sikar"), null);

  // Inside Mumbai's geofence
  const containing = findCityContainingLocation(19.076, 72.8777);
  assert.equal(containing?.city?.name, "Mumbai");

  // Sikar, Rajasthan -> nearest Jaipur
  const nearest = findNearestCity(27.6094, 75.1399);
  assert.equal(nearest?.city?.name, "Jaipur");
  assert.ok(nearest.distanceKm > 80 && nearest.distanceKm < 140);

  const suburbMsg = formatUnsupportedCityMessage("Bandra", 19.0596, 72.8295);
  assert.match(suburbMsg, /"Bandra" is not a supported city name/);
  assert.match(suburbMsg, /inside Mumbai's 35 km coverage area/);

  const farMsg = formatUnsupportedCityMessage("Sikar", 27.6094, 75.1399);
  assert.match(farMsg, /"Sikar" is not one of the 24 supported cities/);
  assert.match(farMsg, /Nearest supported city is Jaipur/);

  const outsideMsg = formatOutsideGeofenceMessage("Mumbai", 28.6139, 77.209);
  assert.match(outsideMsg, /outside its 35 km coverage radius/);
  assert.match(outsideMsg, /inside Delhi's coverage area/);
});

test("createOrder returns specific logical error messages for every invalid field", async () => {
  await withRazorpayEnv(async () => {
    const baseUser = { _id: new mongoose.Types.ObjectId(), city: "Mumbai" };
    const validBody = {
      plan: "silver",
      city: "Mumbai",
      pincode: "400001",
      platform: "Swiggy",
      averageDailyDeliveries: 12,
      workHoursPerDay: 8,
      lat: 19.076,
      lon: 72.8777
    };

    const cases = [
      { body: { ...validBody, plan: "" }, code: "PLAN_REQUIRED", pattern: /Select a policy plan/ },
      { body: { ...validBody, city: "" }, code: "CITY_REQUIRED", pattern: /City is required/ },
      {
        body: { ...validBody, city: "Sikar", lat: 27.6094, lon: 75.1399 },
        code: "CITY_NOT_SUPPORTED",
        pattern: /"Sikar" is not one of the 24 supported cities.*Jaipur/
      },
      { body: { ...validBody, pincode: "   " }, code: "PINCODE_REQUIRED", pattern: /Pincode is required/ },
      { body: { ...validBody, platform: "" }, code: "PLATFORM_REQUIRED", pattern: /Select your delivery platform/ },
      { body: { ...validBody, platform: "Uber" }, code: "INVALID_PLATFORM", pattern: /"Uber" is not a supported delivery platform/ },
      {
        body: { ...validBody, averageDailyDeliveries: undefined },
        code: "DAILY_DELIVERIES_REQUIRED",
        pattern: /average daily deliveries/i
      },
      {
        body: { ...validBody, averageDailyDeliveries: 0 },
        code: "INVALID_DAILY_DELIVERIES",
        pattern: /greater than 0/
      },
      {
        body: { ...validBody, workHoursPerDay: "" },
        code: "WORK_HOURS_REQUIRED",
        pattern: /daily work hours/i
      },
      {
        body: { ...validBody, workHoursPerDay: 25 },
        code: "INVALID_WORK_HOURS",
        pattern: /at most 24/
      },
      {
        body: { ...validBody, lat: undefined, lon: undefined },
        code: "LOCATION_REQUIRED",
        pattern: /GPS coordinates are required/
      },
      {
        body: { ...validBody, lat: 120, lon: 72.8777 },
        code: "INVALID_LOCATION",
        pattern: /GPS coordinates are invalid/
      },
      {
        body: { ...validBody, city: "Mumbai", lat: 28.6139, lon: 77.209 },
        code: "OUTSIDE_CITY_GEOFENCE",
        pattern: /outside its 35 km coverage radius.*Delhi/
      }
    ];

    for (const c of cases) {
      const res = makeRes();
      await policyController.createOrder({ user: baseUser, body: c.body }, res);
      assert.equal(res.statusCode, 400, `Expected 400 for ${c.code}`);
      assert.equal(res.body.code, c.code);
      assert.match(res.body.message, c.pattern);
      assert.doesNotMatch(res.body.message, /Complete all rider & plan details/);
    }
  });
});

test("createOrder validates plan before updating the user document", async () => {
  await withRazorpayEnv(async () => {
    const originals = {
      policyFindOne: Policy.findOne,
      planFindOne: PolicyPlan.findOne,
      userUpdate: User.findByIdAndUpdate
    };
    let userUpdated = false;
    Policy.findOne = async () => null;
    PolicyPlan.findOne = async () => null;
    User.findByIdAndUpdate = async () => {
      userUpdated = true;
      return {};
    };

    try {
      const res = makeRes();
      await policyController.createOrder(
        {
          user: { _id: new mongoose.Types.ObjectId() },
          body: {
            plan: "platinum",
            city: "Bangalore",
            pincode: "560001",
            platform: "Zomato",
            averageDailyDeliveries: 10,
            workHoursPerDay: 8,
            lat: 12.9716,
            lon: 77.5946
          }
        },
        res
      );
      assert.equal(res.statusCode, 400);
      assert.equal(res.body.code, "INVALID_PLAN");
      assert.match(res.body.message, /"platinum"/);
      assert.equal(userUpdated, false);
    } finally {
      Policy.findOne = originals.policyFindOne;
      PolicyPlan.findOne = originals.planFindOne;
      User.findByIdAndUpdate = originals.userUpdate;
    }
  });
});

test("verifyPayment reports exact missing Razorpay fields and handles non-string signature", async () => {
  await withRazorpayEnv(async () => {
    const res1 = makeRes();
    await policyController.verifyPayment(
      { user: { _id: new mongoose.Types.ObjectId() }, body: { razorpay_order_id: "order_1" } },
      res1
    );
    assert.equal(res1.statusCode, 400);
    assert.equal(res1.body.code, "MISSING_PAYMENT_FIELDS");
    assert.match(res1.body.message, /razorpay_payment_id, razorpay_signature/);

    const res2 = makeRes();
    await policyController.verifyPayment(
      {
        user: { _id: new mongoose.Types.ObjectId() },
        body: {
          razorpay_order_id: "order_1",
          razorpay_payment_id: "pay_1",
          razorpay_signature: { bad: true }
        }
      },
      res2
    );
    assert.equal(res2.statusCode, 400);
    assert.equal(res2.body.message, "Invalid payment signature");
  });
});

test("submitManualPayment returns specific errors for missing/unsupported city, location, and UTR", async () => {
  await withRazorpayEnv(async () => {
    const originalPlanFindOne = PolicyPlan.findOne;
    PolicyPlan.findOne = async ({ name }) => (name === "silver" ? { name: "silver", isActive: true } : null);
    try {
      const cases = [
        { user: { _id: 1 }, body: { utr: "UTR12345" }, code: "PLAN_REQUIRED" },
        { user: { _id: 1 }, body: { plan: "silver", utr: "" }, code: "UTR_REQUIRED" },
        { user: { _id: 1 }, body: { plan: "silver", utr: "ab" }, code: "INVALID_UTR" },
        { user: { _id: 1 }, body: { plan: "gold", utr: "UTR12345" }, code: "INVALID_PLAN" },
        { user: { _id: 1, city: "" }, body: { plan: "silver", utr: "UTR12345" }, code: "CITY_REQUIRED" },
        { user: { _id: 1, city: "Sikar" }, body: { plan: "silver", utr: "UTR12345" }, code: "CITY_NOT_SUPPORTED" },
        { user: { _id: 1, city: "Mumbai", location: {} }, body: { plan: "silver", utr: "UTR12345" }, code: "LOCATION_REQUIRED" },
        {
          user: { _id: 1, city: "Mumbai", location: { lat: 28.6139, lon: 77.209 } },
          body: { plan: "silver", utr: "UTR12345" },
          code: "OUTSIDE_CITY_GEOFENCE"
        }
      ];

      for (const c of cases) {
        const res = makeRes();
        await policyController.submitManualPayment({ user: c.user, body: c.body }, res);
        assert.equal(res.statusCode, 400, `Expected 400 for ${c.code}`);
        assert.equal(res.body.code, c.code);
      }
    } finally {
      PolicyPlan.findOne = originalPlanFindOne;
    }
  });
});

test("estimatePremium reports specific invalid plan and unsupported city errors", async () => {
  const originalPlanFindOne = PolicyPlan.findOne;
  PolicyPlan.findOne = () => ({ lean: async () => null });
  try {
    const resPlan = makeRes();
    await policyController.estimatePremium({ body: { city: "Mumbai", plan: "unknown" } }, resPlan);
    assert.equal(resPlan.statusCode, 400);
    assert.equal(resPlan.body.code, "INVALID_PLAN");
    assert.match(resPlan.body.message, /"unknown"/);

    const resCity = makeRes();
    await policyController.estimatePremium({ body: { city: "Sikar", plan: "silver" } }, resCity);
    assert.equal(resCity.statusCode, 400);
    assert.equal(resCity.body.code, "CITY_NOT_SUPPORTED");
    assert.match(resCity.body.message, /"Sikar"/);
  } finally {
    PolicyPlan.findOne = originalPlanFindOne;
  }
});

test("authController.onboarding surfaces first specific Zod error message", async () => {
  const res = makeRes();
  await authController.onboarding(
    {
      clerkId: "user_test",
      body: {
        phone: "9999999999",
        upiId: "bad-upi",
        city: "Mumbai",
        pincode: "400001",
        platform: "Swiggy",
        averageDailyDeliveries: 10,
        workHoursPerDay: 8,
        location: { lat: 19.076, lon: 72.8777 }
      }
    },
    res
  );
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, "Enter a valid UPI ID");
  assert.ok(res.body.errors.upiId);
});

test("claimsController.adminUpdateClaimStatus reports paid claim error before generic state check", async () => {
  const originalFindById = Claim.findById;
  Claim.findById = async () => ({ _id: new mongoose.Types.ObjectId(), status: "paid" });
  try {
    const res = makeRes();
    await claimsController.adminUpdateClaimStatus(
      {
        params: { claimId: new mongoose.Types.ObjectId().toString() },
        body: { decision: "rejected", adminNote: "Already settled check" }
      },
      res
    );
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, "CLAIM_ALREADY_PAID");
    assert.equal(res.body.message, "Cannot modify a paid claim");
  } finally {
    Claim.findById = originalFindById;
  }
});

test("weatherController.simulateWeather validates city, condition, and numeric value separately", async () => {
  const adminUser = { role: "admin" };

  const resCity = makeRes();
  await weatherController.simulateWeather({ user: adminUser, body: { condition: "heavy_rain", value: 100 } }, resCity);
  assert.equal(resCity.statusCode, 400);
  assert.match(resCity.body.message, /City is required/);

  const resUnsupported = makeRes();
  await weatherController.simulateWeather(
    { user: adminUser, body: { city: "Sikar", condition: "heavy_rain", value: 100 } },
    resUnsupported
  );
  assert.equal(resUnsupported.statusCode, 400);
  assert.equal(resUnsupported.body.code, "CITY_NOT_SUPPORTED");

  const resVal = makeRes();
  await weatherController.simulateWeather(
    { user: adminUser, body: { city: "Mumbai", condition: "heavy_rain", value: "abc" } },
    resVal
  );
  assert.equal(resVal.statusCode, 400);
  assert.match(resVal.body.message, /numeric trigger value/i);
});
