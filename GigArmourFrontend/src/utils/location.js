/**
 * High-accuracy browser geolocation helper.
 *
 * Instead of accepting the first stale/coarse cached reading from
 * getCurrentPosition(), this uses watchPosition() with maximumAge: 0 and
 * keeps the lowest-accuracy-radius fix until precision <= desiredAccuracy
 * or maxWaitMs elapses.
 */
export const getAccurateLocation = ({
  desiredAccuracy = 100,
  maxWaitMs = 8000
} = {}) => {
  if (!navigator.geolocation) {
    return Promise.reject(new Error("Geolocation not supported"));
  }

  return new Promise((resolve, reject) => {
    let bestPosition = null;
    let settled = false;
    let watchId = null;
    let timer = null;

    const cleanup = () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const finishWithBest = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (bestPosition) {
        resolve({
          latitude: bestPosition.coords.latitude,
          longitude: bestPosition.coords.longitude,
          accuracy: bestPosition.coords.accuracy
        });
      } else {
        reject(new Error("Unable to determine your location"));
      }
    };

    timer = setTimeout(finishWithBest, maxWaitMs);

    watchId = navigator.geolocation.watchPosition(
      (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        if (
          !Number.isFinite(latitude) ||
          !Number.isFinite(longitude) ||
          (latitude === 0 && longitude === 0)
        ) {
          return;
        }

        if (
          !bestPosition ||
          (Number.isFinite(accuracy) && accuracy < bestPosition.coords.accuracy)
        ) {
          bestPosition = position;
        }

        if (Number.isFinite(accuracy) && accuracy <= desiredAccuracy) {
          finishWithBest();
        }
      },
      (error) => {
        // Permission denied — fail immediately instead of waiting for timeout
        if (error.code === error.PERMISSION_DENIED) {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error("Geolocation permission denied"));
          return;
        }
        // If we already captured at least one valid fix, use it
        if (bestPosition) {
          finishWithBest();
          return;
        }
        // Wait for timer to expire before failing on transient POSITION_UNAVAILABLE
        if (error.code === error.TIMEOUT) {
          finishWithBest();
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: maxWaitMs
      }
    );
  });
};

export const reverseGeocode = async (lat, lon) => {
  const params = new URLSearchParams({
    format: "jsonv2",
    lat: String(lat),
    lon: String(lon),
    addressdetails: "1",
    zoom: "18",
    "accept-language": "en"
  });

  const response = await fetch(
    `https://nominatim.openstreetmap.org/reverse?${params.toString()}`,
    { headers: { Accept: "application/json" } }
  );

  if (!response.ok) {
    throw new Error("Reverse geocoding failed");
  }

  const data = await response.json();
  const addr = data?.address || {};

  return {
    city:
      addr.city ||
      addr.town ||
      addr.municipality ||
      addr.village ||
      addr.suburb ||
      addr.city_district ||
      addr.state_district ||
      addr.county ||
      "",
    pincode: addr.postcode || "",
    area: addr.neighbourhood || addr.suburb || addr.road || ""
  };
};

export const CITY_ALIASES = {
  "new delhi": "Delhi",
  "nct of delhi": "Delhi",
  "delhi ncr": "Delhi",
  "central delhi": "Delhi",
  "south delhi": "Delhi",
  "north delhi": "Delhi",
  "east delhi": "Delhi",
  "west delhi": "Delhi",
  "old delhi": "Delhi",
  bombay: "Mumbai",
  "greater mumbai": "Mumbai",
  "mumbai city": "Mumbai",
  "mumbai suburban": "Mumbai",
  calcutta: "Kolkata",
  madras: "Chennai",
  gurgaon: "Gurugram",
  bangalore: "Bengaluru",
  "bengaluru urban": "Bengaluru",
  "bangalore urban": "Bengaluru",
  poona: "Pune",
  cochin: "Kochi",
  ernakulam: "Kochi",
  baroda: "Vadodara",
  vizag: "Visakhapatnam",
  trivandrum: "Thiruvananthapuram",
  mysore: "Mysuru"
};

const normalizeCityKey = (name) =>
  String(name || "").trim().replace(/\s+/g, " ").toLowerCase();

const isValidCoords = (lat, lon) =>
  Number.isFinite(lat) &&
  Number.isFinite(lon) &&
  lat >= -90 &&
  lat <= 90 &&
  lon >= -180 &&
  lon <= 180;

export const haversineKm = (a, b) => {
  const toRad = (n) => (n * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
};

const formatDistanceKm = (distanceKm, radiusKm = 0) =>
  distanceKm < radiusKm + 1
    ? `${Math.round(distanceKm * 10) / 10} km`
    : `${Math.round(distanceKm)} km`;

export const findCityByName = (cityName, cities = []) => {
  const key = normalizeCityKey(cityName);
  if (!key || !Array.isArray(cities) || cities.length === 0) return null;
  const byName = new Map(
    cities
      .filter((c) => c && typeof c === "object" && c.name)
      .map((c) => [c.name.toLowerCase(), c])
  );
  const direct = byName.get(key);
  if (direct) return { city: direct, source: "name" };
  const aliased = CITY_ALIASES[key];
  if (aliased && byName.has(aliased.toLowerCase())) {
    return { city: byName.get(aliased.toLowerCase()), source: "alias" };
  }
  return null;
};

export const findNearestSupportedCity = (lat, lon, cities = []) => {
  const latNum = Number(lat);
  const lonNum = Number(lon);
  if (!isValidCoords(latNum, lonNum) || !Array.isArray(cities) || cities.length === 0) {
    return null;
  }
  let nearest = null;
  for (const city of cities) {
    if (!city?.coordinates || !Number.isFinite(city.coordinates.lat) || !Number.isFinite(city.coordinates.lng)) {
      continue;
    }
    const distanceKm = haversineKm(city.coordinates, { lat: latNum, lng: lonNum });
    if (!nearest || distanceKm < nearest.distanceKm) {
      nearest = { city, distanceKm };
    }
  }
  return nearest;
};

export const resolveSupportedCity = ({ detectedCity, lat, lon, cities = [] }) => {
  if (!Array.isArray(cities) || cities.length === 0) {
    return { city: null, source: "unknown", distanceKm: null, nearestCity: null };
  }
  const byName = findCityByName(detectedCity, cities);
  if (byName) {
    const latNum = Number(lat);
    const lonNum = Number(lon);
    const distanceKm =
      lat != null && lon != null && isValidCoords(latNum, lonNum) && byName.city.coordinates
        ? haversineKm(byName.city.coordinates, { lat: latNum, lng: lonNum })
        : null;
    return {
      city: byName.city,
      source: byName.source,
      distanceKm,
      nearestCity: null
    };
  }
  const nearest = findNearestSupportedCity(lat, lon, cities);
  if (nearest && nearest.distanceKm <= nearest.city.geofenceRadiusKm) {
    return {
      city: nearest.city,
      source: "geofence",
      distanceKm: nearest.distanceKm,
      nearestCity: null
    };
  }
  return {
    city: null,
    source: "none",
    distanceKm: nearest?.distanceKm ?? null,
    nearestCity: nearest?.city ?? null
  };
};

export const formatCityIssue = ({ cityName, lat, lon, cities = [] }) => {
  if (!Array.isArray(cities) || cities.length === 0) return null;
  const label = String(cityName || "").trim();
  const hasCoords =
    lat !== undefined &&
    lat !== null &&
    String(lat).trim() !== "" &&
    lon !== undefined &&
    lon !== null &&
    String(lon).trim() !== "";
  const latNum = Number(lat);
  const lonNum = Number(lon);
  const validCoords = hasCoords && isValidCoords(latNum, lonNum);

  if (!label) return null;

  const matched = findCityByName(label, cities);
  if (!matched) {
    const nearest = validCoords ? findNearestSupportedCity(latNum, lonNum, cities) : null;
    if (nearest && nearest.distanceKm <= nearest.city.geofenceRadiusKm) {
      return `"${label}" is not a supported city name, though your GPS is inside ${nearest.city.name}'s ${nearest.city.geofenceRadiusKm} km coverage area (${formatDistanceKm(nearest.distanceKm, nearest.city.geofenceRadiusKm)} from center). Select ${nearest.city.name} or tap Re-detect location.`;
    }
    if (nearest) {
      return `"${label}" is not one of the ${cities.length} supported cities. Nearest supported city is ${nearest.city.name} (${formatDistanceKm(nearest.distanceKm)} away).`;
    }
    return `"${label}" is not one of the ${cities.length} supported cities.`;
  }

  if (validCoords && matched.city.coordinates && Number.isFinite(matched.city.geofenceRadiusKm)) {
    const distanceKm = haversineKm(matched.city.coordinates, { lat: latNum, lng: lonNum });
    if (distanceKm > matched.city.geofenceRadiusKm) {
      const nearest = findNearestSupportedCity(latNum, lonNum, cities);
      const base = `Your location is ${formatDistanceKm(distanceKm, matched.city.geofenceRadiusKm)} from ${matched.city.name}, outside its ${matched.city.geofenceRadiusKm} km coverage radius.`;
      if (
        nearest &&
        nearest.city.cityId !== matched.city.cityId &&
        nearest.distanceKm <= nearest.city.geofenceRadiusKm
      ) {
        return `${base} You appear to be inside ${nearest.city.name}'s coverage area.`;
      }
      return base;
    }
  }

  return null;
};

export const formatAccuracy = (meters) => {
  if (!Number.isFinite(meters)) return null;
  if (meters >= 1000) {
    return `±${(meters / 1000).toFixed(1)} km`;
  }
  return `±${Math.round(meters)} m`;
};
