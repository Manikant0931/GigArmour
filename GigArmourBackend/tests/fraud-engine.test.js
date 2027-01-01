const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const axios = require("axios");

const Claim = require("../models/Claim");
const User = require("../models/User");
const fraudDetectionService = require("../services/fraudDetectionService");
const weatherService = require("../services/weatherService");

test("fraud layer caps normalize to exactly 100 points", () => {
  const caps = fraudDetectionService.LAYER_CAPS;
  assert.deepEqual(caps, {
    layer1_gps: 30,
    layer2_behavioral: 25,
    layer3_network: 25,
    layer4_crosscheck: 20
  });
  assert.equal(Object.values(caps).reduce((total, value) => total + value, 0), 100);
});

test("GPS layer detects impossible travel but permits normal movement", async () => {
  const user = {
    _id: new mongoose.Types.ObjectId(),
    city: "Delhi",
    location: { lat: 28.6139, lon: 77.209 },
    lastKnownLocation: {
      lat: 19.076,
      lng: 72.8777,
      updatedAt: new Date(Date.now() - 4 * 60_000)
    }
  };
  const impossibleTravel = await fraudDetectionService.evaluateGpsLayer(
    { triggerSource: "manual_check" },
    user,
    { currentCoordinates: { lat: 28.6139, lon: 77.209 } }
  );
  assert.equal(impossibleTravel.score, 20);
  assert.equal(impossibleTravel.signals[0].code, "IMPOSSIBLE_TRAVEL_VELOCITY");
  assert.match(impossibleTravel.signals[0].summary, /km\/h/);

  const normalMovement = await fraudDetectionService.evaluateGpsLayer(
    { triggerSource: "manual_check" },
    {
      ...user,
      lastKnownLocation: {
        lat: 28.6139,
        lng: 77.209,
        updatedAt: new Date(Date.now() - 60 * 60_000)
      }
    },
    { currentCoordinates: { lat: 28.615, lon: 77.209 } }
  );
  assert.equal(normalMovement.signals.length, 0);
});

test("network layer detects shared UPI and recent IP/device rings", async () => {
  const originalCountDocuments = Claim.countDocuments;
  const originalDistinct = Claim.distinct;
  const originalUserCountDocuments = User.countDocuments;
  const userId = new mongoose.Types.ObjectId();
  const otherIds = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
  Claim.countDocuments = async () => 0;
  Claim.distinct = async () => otherIds;
  User.countDocuments = async () => 2;

  try {
    const result = await fraudDetectionService.evaluateNetworkLayer(
      { _id: new mongoose.Types.ObjectId(), userId, ipHash: "hashed-ip" },
      {
        _id: userId,
        role: "rider",
        upiId: "rider@upi",
        lastIpHash: "hashed-ip"
      }
    );
    const upiSignal = result.signals.find((signal) => signal.code === "SHARED_UPI_IDENTIFIER");
    const ringSignal = result.signals.find((signal) => signal.code === "SHARED_IP_OR_DEVICE_RING");
    assert.equal(upiSignal.linkedAccountCount, 3);
    assert.equal(ringSignal.linkedAccountCount, 3);
    assert.equal(result.score, 25);
    for (const signal of result.signals) {
      assert.ok(signal.summary.trim().split(/\s+/).length <= 8);
    }
  } finally {
    Claim.countDocuments = originalCountDocuments;
    Claim.distinct = originalDistinct;
    User.countDocuments = originalUserCountDocuments;
  }
});

test("Tomorrow.io failure falls back to normalized OpenWeatherMap; divergence scores", async () => {
  const originalAxiosGet = axios.get;
  const originalNodeEnv = process.env.NODE_ENV;
  const originalTomorrowKey = process.env.TOMORROW_API_KEY;
  const originalOpenWeatherKey = process.env.OPENWEATHER_API_KEY;
  const originalUseMocks = process.env.USE_MOCK_EXTERNAL_APIS;
  const timeouts = [];
  process.env.NODE_ENV = "production";
  process.env.TOMORROW_API_KEY = "tomorrow-test-key";
  process.env.OPENWEATHER_API_KEY = "openweather-test-key";
  delete process.env.USE_MOCK_EXTERNAL_APIS;
  axios.get = async (url, options) => {
    timeouts.push(options.timeout);
    if (url.includes("tomorrow.io")) throw new Error("rate limited");
    if (url.endsWith("/weather")) {
      return {
        data: {
          main: { temp: 32 },
          visibility: 7000,
          rain: { "3h": 18 }
        }
      };
    }
    return {
      data: {
        list: [{ main: { aqi: 4 }, components: { pm2_5: 55, pm10: 90 } }]
      }
    };
  };

  try {
    const snapshot = await weatherService.getWeatherForLocation({ city: "Mumbai" });
    assert.equal(snapshot.source, "openweathermap_fallback");
    assert.equal(snapshot.provider, "openweathermap");
    assert.equal(snapshot.visibility, 7000);
    assert.equal(snapshot.temperature, 32);
    assert.equal(snapshot.precipitationIntensity, 18);
    assert.equal(snapshot.aqi, 200);
    assert.ok(timeouts.every((timeout) => timeout === 5000));

    const claim = {
      triggerType: "heavy_rain",
      triggerValue: 120,
      threshold: 100
    };
    const crossCheck = await fraudDetectionService.evaluateCrossCheckLayer(claim, {}, {
      secondaryWeatherSnapshot: { precipitationIntensity: 40 }
    });
    assert.equal(crossCheck.score, 15);
    assert.equal(crossCheck.signals[0].code, "SECONDARY_WEATHER_DIVERGENCE");
  } finally {
    axios.get = originalAxiosGet;
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalTomorrowKey === undefined) delete process.env.TOMORROW_API_KEY;
    else process.env.TOMORROW_API_KEY = originalTomorrowKey;
    if (originalOpenWeatherKey === undefined) delete process.env.OPENWEATHER_API_KEY;
    else process.env.OPENWEATHER_API_KEY = originalOpenWeatherKey;
    if (originalUseMocks === undefined) delete process.env.USE_MOCK_EXTERNAL_APIS;
    else process.env.USE_MOCK_EXTERNAL_APIS = originalUseMocks;
  }
});

test("weather lookup fails clearly instead of serving unconfigured mock data", async () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalTomorrowKey = process.env.TOMORROW_API_KEY;
  const originalOpenWeatherKey = process.env.OPENWEATHER_API_KEY;
  const originalUseMocks = process.env.USE_MOCK_EXTERNAL_APIS;
  process.env.NODE_ENV = "development";
  delete process.env.TOMORROW_API_KEY;
  delete process.env.OPENWEATHER_API_KEY;
  delete process.env.USE_MOCK_EXTERNAL_APIS;

  try {
    await assert.rejects(
      weatherService.getWeatherForLocation({ city: "Mumbai" }),
      /Set TOMORROW_API_KEY or OPENWEATHER_API_KEY/
    );
  } finally {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalTomorrowKey === undefined) delete process.env.TOMORROW_API_KEY;
    else process.env.TOMORROW_API_KEY = originalTomorrowKey;
    if (originalOpenWeatherKey === undefined) delete process.env.OPENWEATHER_API_KEY;
    else process.env.OPENWEATHER_API_KEY = originalOpenWeatherKey;
    if (originalUseMocks === undefined) delete process.env.USE_MOCK_EXTERNAL_APIS;
    else process.env.USE_MOCK_EXTERNAL_APIS = originalUseMocks;
  }
});
