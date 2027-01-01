const CITIES = [
  { cityId:"delhi",name:"Delhi",state:"Delhi",coordinates:{lat:28.6139,lng:77.2090},geofenceRadiusKm:35,riskTier:"high",weeklyPremiumInr:70,primaryHazards:["aqi_spike","extreme_heat","low_visibility"] },
  { cityId:"mumbai",name:"Mumbai",state:"Maharashtra",coordinates:{lat:19.0760,lng:72.8777},geofenceRadiusKm:35,riskTier:"high",weeklyPremiumInr:70,primaryHazards:["heavy_rain","flood_risk","low_visibility"] },
  { cityId:"kolkata",name:"Kolkata",state:"West Bengal",coordinates:{lat:22.5726,lng:88.3639},geofenceRadiusKm:35,riskTier:"high",weeklyPremiumInr:70,primaryHazards:["heavy_rain","flood_risk","heat"] },
  { cityId:"chennai",name:"Chennai",state:"Tamil Nadu",coordinates:{lat:13.0827,lng:80.2707},geofenceRadiusKm:35,riskTier:"high",weeklyPremiumInr:70,primaryHazards:["extreme_heat","flood_risk","low_visibility"] },
  { cityId:"gurugram",name:"Gurugram",state:"Haryana",coordinates:{lat:28.4595,lng:77.0266},geofenceRadiusKm:35,riskTier:"high",weeklyPremiumInr:70,primaryHazards:["aqi_spike","extreme_heat","low_visibility"] },
  { cityId:"noida",name:"Noida",state:"Uttar Pradesh",coordinates:{lat:28.5355,lng:77.3910},geofenceRadiusKm:35,riskTier:"high",weeklyPremiumInr:70,primaryHazards:["aqi_spike","low_visibility","extreme_heat"] },
  { cityId:"patna",name:"Patna",state:"Bihar",coordinates:{lat:25.5941,lng:85.1376},geofenceRadiusKm:35,riskTier:"high",weeklyPremiumInr:70,primaryHazards:["flood_risk","aqi_spike","heat"] },
  { cityId:"ahmedabad",name:"Ahmedabad",state:"Gujarat",coordinates:{lat:23.0225,lng:72.5714},geofenceRadiusKm:35,riskTier:"high",weeklyPremiumInr:70,primaryHazards:["extreme_heat","aqi_spike","low_visibility"] },
  { cityId:"bengaluru",name:"Bengaluru",state:"Karnataka",coordinates:{lat:12.9716,lng:77.5946},geofenceRadiusKm:30,riskTier:"medium",weeklyPremiumInr:40,primaryHazards:["heavy_rain","flood_risk","low_visibility"] },
  { cityId:"hyderabad",name:"Hyderabad",state:"Telangana",coordinates:{lat:17.3850,lng:78.4867},geofenceRadiusKm:30,riskTier:"medium",weeklyPremiumInr:40,primaryHazards:["extreme_heat","aqi_spike","heavy_rain"] },
  { cityId:"pune",name:"Pune",state:"Maharashtra",coordinates:{lat:18.5204,lng:73.8567},geofenceRadiusKm:30,riskTier:"medium",weeklyPremiumInr:40,primaryHazards:["heavy_rain","extreme_heat","low_visibility"] },
  { cityId:"jaipur",name:"Jaipur",state:"Rajasthan",coordinates:{lat:26.9124,lng:75.7873},geofenceRadiusKm:30,riskTier:"medium",weeklyPremiumInr:40,primaryHazards:["extreme_heat","aqi_spike","low_visibility"] },
  { cityId:"lucknow",name:"Lucknow",state:"Uttar Pradesh",coordinates:{lat:26.8467,lng:80.9462},geofenceRadiusKm:30,riskTier:"medium",weeklyPremiumInr:40,primaryHazards:["aqi_spike","extreme_heat","low_visibility"] },
  { cityId:"kochi",name:"Kochi",state:"Kerala",coordinates:{lat:9.9312,lng:76.2673},geofenceRadiusKm:30,riskTier:"medium",weeklyPremiumInr:40,primaryHazards:["heavy_rain","flood_risk","low_visibility"] },
  { cityId:"surat",name:"Surat",state:"Gujarat",coordinates:{lat:21.1702,lng:72.8311},geofenceRadiusKm:30,riskTier:"medium",weeklyPremiumInr:40,primaryHazards:["heavy_rain","flood_risk","extreme_heat"] },
  { cityId:"nagpur",name:"Nagpur",state:"Maharashtra",coordinates:{lat:21.1458,lng:79.0882},geofenceRadiusKm:30,riskTier:"medium",weeklyPremiumInr:40,primaryHazards:["extreme_heat","aqi_spike","heavy_rain"] },
  { cityId:"indore",name:"Indore",state:"Madhya Pradesh",coordinates:{lat:22.7196,lng:75.8577},geofenceRadiusKm:25,riskTier:"low",weeklyPremiumInr:20,primaryHazards:["extreme_heat","aqi_spike","heavy_rain"] },
  { cityId:"bhopal",name:"Bhopal",state:"Madhya Pradesh",coordinates:{lat:23.2599,lng:77.4126},geofenceRadiusKm:25,riskTier:"low",weeklyPremiumInr:20,primaryHazards:["extreme_heat","heavy_rain","aqi_spike"] },
  { cityId:"chandigarh",name:"Chandigarh",state:"Chandigarh",coordinates:{lat:30.7333,lng:76.7794},geofenceRadiusKm:25,riskTier:"low",weeklyPremiumInr:20,primaryHazards:["aqi_spike","low_visibility","extreme_heat"] },
  { cityId:"coimbatore",name:"Coimbatore",state:"Tamil Nadu",coordinates:{lat:11.0168,lng:76.9558},geofenceRadiusKm:25,riskTier:"low",weeklyPremiumInr:20,primaryHazards:["heavy_rain","low_visibility","extreme_heat"] },
  { cityId:"vadodara",name:"Vadodara",state:"Gujarat",coordinates:{lat:22.3072,lng:73.1812},geofenceRadiusKm:25,riskTier:"low",weeklyPremiumInr:20,primaryHazards:["heavy_rain","extreme_heat","aqi_spike"] },
  { cityId:"visakhapatnam",name:"Visakhapatnam",state:"Andhra Pradesh",coordinates:{lat:17.6868,lng:83.2185},geofenceRadiusKm:25,riskTier:"low",weeklyPremiumInr:20,primaryHazards:["heavy_rain","flood_risk","low_visibility"] },
  { cityId:"thiruvananthapuram",name:"Thiruvananthapuram",state:"Kerala",coordinates:{lat:8.5241,lng:76.9366},geofenceRadiusKm:25,riskTier:"low",weeklyPremiumInr:20,primaryHazards:["heavy_rain","flood_risk","low_visibility"] },
  { cityId:"mysuru",name:"Mysuru",state:"Karnataka",coordinates:{lat:12.2958,lng:76.6394},geofenceRadiusKm:25,riskTier:"low",weeklyPremiumInr:20,primaryHazards:["extreme_heat","heavy_rain","low_visibility"] }
];

const CITY_ALIASES = {
  "new delhi": "Delhi",
  "nct of delhi": "Delhi",
  "delhi ncr": "Delhi",
  "central delhi": "Delhi",
  "south delhi": "Delhi",
  "north delhi": "Delhi",
  "east delhi": "Delhi",
  "west delhi": "Delhi",
  "old delhi": "Delhi",
  "bombay": "Mumbai",
  "greater mumbai": "Mumbai",
  "mumbai city": "Mumbai",
  "mumbai suburban": "Mumbai",
  "calcutta": "Kolkata",
  "madras": "Chennai",
  "gurgaon": "Gurugram",
  "bangalore": "Bengaluru",
  "bengaluru urban": "Bengaluru",
  "bangalore urban": "Bengaluru",
  "poona": "Pune",
  "cochin": "Kochi",
  "ernakulam": "Kochi",
  "baroda": "Vadodara",
  "vizag": "Visakhapatnam",
  "trivandrum": "Thiruvananthapuram",
  "mysore": "Mysuru"
};

const normalizeCityKey = (name) => String(name || "").trim().replace(/\s+/g, " ").toLowerCase();
const byName = new Map(CITIES.map((city) => [city.name.toLowerCase(), city]));
const getCityByName = (name) => {
  const key = normalizeCityKey(name);
  if (!key) return null;
  const direct = byName.get(key);
  if (direct) return direct;
  const aliased = CITY_ALIASES[key];
  return aliased ? byName.get(aliased.toLowerCase()) || null : null;
};
const isValidCoords = (lat, lng) =>
  Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
const haversineKm = (a, b) => {
  const toRad = (n) => n * Math.PI / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
};
const findNearestCity = (lat, lng) => {
  if (!isValidCoords(lat, lng)) return null;
  let nearest = null;
  for (const city of CITIES) {
    const distanceKm = haversineKm(city.coordinates, { lat, lng });
    if (!nearest || distanceKm < nearest.distanceKm) {
      nearest = { city, distanceKm };
    }
  }
  return nearest;
};
const findCityContainingLocation = (lat, lng) => {
  const nearest = findNearestCity(lat, lng);
  if (!nearest) return null;
  return nearest.distanceKm <= nearest.city.geofenceRadiusKm ? nearest : null;
};
const isLocationInsideCity = (cityName, lat, lng) => {
  const city = getCityByName(cityName);
  if (!city || !isValidCoords(lat, lng)) return false;
  return haversineKm({ lat: city.coordinates.lat, lng: city.coordinates.lng }, { lat, lng }) <= city.geofenceRadiusKm;
};
const formatDistanceKm = (distanceKm, radiusKm = 0) =>
  distanceKm < radiusKm + 1 ? `${Math.round(distanceKm * 10) / 10} km` : `${Math.round(distanceKm)} km`;
const formatUnsupportedCityMessage = (cityName, lat, lng) => {
  const label = String(cityName || "").trim();
  const base = label
    ? `"${label}" is not one of the ${CITIES.length} supported cities.`
    : `City is required. Choose one of the ${CITIES.length} supported cities.`;
  const nearest = findNearestCity(lat, lng);
  if (!nearest) {
    return `${base} Select a supported city from your profile or re-detect your location.`;
  }
  if (nearest.distanceKm <= nearest.city.geofenceRadiusKm) {
    return `"${label}" is not a supported city name, though your GPS is inside ${nearest.city.name}'s ${nearest.city.geofenceRadiusKm} km coverage area (${formatDistanceKm(nearest.distanceKm, nearest.city.geofenceRadiusKm)} from center). Select ${nearest.city.name} or tap Re-detect location.`;
  }
  return `${base} Nearest supported city is ${nearest.city.name} (${formatDistanceKm(nearest.distanceKm)} away).`;
};
const formatOutsideGeofenceMessage = (cityOrName, lat, lng) => {
  const city = typeof cityOrName === "string" ? getCityByName(cityOrName) : cityOrName;
  if (!city) return formatUnsupportedCityMessage(cityOrName, lat, lng);
  if (!isValidCoords(lat, lng)) {
    return `Valid GPS coordinates are required to verify you are within ${city.geofenceRadiusKm} km of ${city.name}.`;
  }
  const distanceKm = haversineKm(city.coordinates, { lat, lng });
  const containing = findCityContainingLocation(lat, lng);
  const base = `Your location is ${formatDistanceKm(distanceKm, city.geofenceRadiusKm)} from ${city.name}, outside its ${city.geofenceRadiusKm} km coverage radius.`;
  if (containing && containing.city.cityId !== city.cityId) {
    return `${base} You appear to be inside ${containing.city.name}'s coverage area.`;
  }
  return base;
};

module.exports = {
  CITIES,
  CITY_ALIASES,
  getCityByName,
  isLocationInsideCity,
  haversineKm,
  findNearestCity,
  findCityContainingLocation,
  formatUnsupportedCityMessage,
  formatOutsideGeofenceMessage
};
