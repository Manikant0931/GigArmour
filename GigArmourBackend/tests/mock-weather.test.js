const test = require("node:test");
const assert = require("node:assert/strict");

const WeatherSnapshot = require("../models/WeatherSnapshot");
const triggerEngine = require("../services/triggerEngine");
const weatherService = require("../services/weatherService");

test("weather mocks share deterministic values and canonical units", async () => {
  const originalFindOne = WeatherSnapshot.findOne;
  const originalCreate = WeatherSnapshot.create;
  const originalNodeEnv = process.env.NODE_ENV;
  const originalTomorrowKey = process.env.TOMORROW_API_KEY;
  const originalUseMocks = process.env.USE_MOCK_EXTERNAL_APIS;
  WeatherSnapshot.findOne = () => ({
    sort: () => ({ lean: async () => null })
  });
  WeatherSnapshot.create = async (data) => data;
  process.env.NODE_ENV = "test";
  delete process.env.TOMORROW_API_KEY;
  delete process.env.USE_MOCK_EXTERNAL_APIS;

  try {
    const fromWeatherService = await weatherService.getCurrentWeatherByCity("Mumbai");
    const fromTriggerEngine = await triggerEngine.fetchRealtimeWeather("Mumbai India");

    for (const field of [
      "rainIntensity",
      "precipitationIntensity",
      "dailyRainMm",
      "temperature",
      "visibility",
      "aqiEPA",
      "finalAQI"
    ]) {
      assert.equal(fromWeatherService[field], fromTriggerEngine[field], `${field} is consistent`);
    }
    assert.ok(fromWeatherService.visibility >= 1000);
    assert.equal(
      fromWeatherService.precipitationIntensity,
      fromWeatherService.rainIntensity * 3
    );
  } finally {
    WeatherSnapshot.findOne = originalFindOne;
    WeatherSnapshot.create = originalCreate;
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalTomorrowKey === undefined) delete process.env.TOMORROW_API_KEY;
    else process.env.TOMORROW_API_KEY = originalTomorrowKey;
    if (originalUseMocks === undefined) delete process.env.USE_MOCK_EXTERNAL_APIS;
    else process.env.USE_MOCK_EXTERNAL_APIS = originalUseMocks;
  }
});
