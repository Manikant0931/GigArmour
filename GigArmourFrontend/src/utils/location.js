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

export const formatAccuracy = (meters) => {
  if (!Number.isFinite(meters)) return null;
  if (meters >= 1000) {
    return `±${(meters / 1000).toFixed(1)} km`;
  }
  return `±${Math.round(meters)} m`;
};
