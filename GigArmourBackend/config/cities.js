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

const byName = new Map(CITIES.map((city) => [city.name.toLowerCase(), city]));
const getCityByName = (name) => byName.get(String(name || "").trim().toLowerCase()) || null;
const haversineKm = (a, b) => {
  const toRad = (n) => n * Math.PI / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
};
const isLocationInsideCity = (cityName, lat, lng) => {
  const city = getCityByName(cityName);
  if (!city || !Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return haversineKm({ lat: city.coordinates.lat, lng: city.coordinates.lng }, { lat, lng }) <= city.geofenceRadiusKm;
};

module.exports = { CITIES, getCityByName, isLocationInsideCity, haversineKm };
