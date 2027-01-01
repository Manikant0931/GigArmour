const getMockWeather = (cityName) => {
  const canonicalName = String(cityName || "").replace(/ India$/i, "").trim();
  const hash = [...canonicalName].reduce((value, character) => (value + character.charCodeAt(0)) % 1000, 0);
  const rainIntensity = hash % 25;
  const precipitationIntensity = rainIntensity * 3;
  const temperature = 24 + (hash % 18);
  const visibility = 1000 + (hash % 4000);
  const particulateMatter25 = 20 + (hash % 80);
  const aqiEPA = 90 + (hash % 180);

  return {
    rainIntensity,
    precipitationIntensity,
    dailyRainMm: rainIntensity * 24,
    temperature,
    visibility,
    particulateMatter25,
    aqiEPA,
    finalAQI: aqiEPA
  };
};

module.exports = { getMockWeather };
