import { describe, expect, it } from "vitest";

import {
  findCityByName,
  formatCityIssue,
  resolveSupportedCity
} from "../utils/location";

const CITIES = [
  { cityId: "mumbai", name: "Mumbai", coordinates: { lat: 19.076, lng: 72.8777 }, geofenceRadiusKm: 35 },
  { cityId: "delhi", name: "Delhi", coordinates: { lat: 28.6139, lng: 77.209 }, geofenceRadiusKm: 35 },
  { cityId: "bengaluru", name: "Bengaluru", coordinates: { lat: 12.9716, lng: 77.5946 }, geofenceRadiusKm: 30 },
  { cityId: "jaipur", name: "Jaipur", coordinates: { lat: 26.9124, lng: 75.7873 }, geofenceRadiusKm: 30 }
];

describe("location city resolution and error messages", () => {
  it("matches canonical names and common aliases", () => {
    expect(findCityByName("Mumbai", CITIES)).toMatchObject({ source: "name", city: { name: "Mumbai" } });
    expect(findCityByName("Bangalore", CITIES)).toMatchObject({ source: "alias", city: { name: "Bengaluru" } });
    expect(findCityByName("New Delhi", CITIES)).toMatchObject({ source: "alias", city: { name: "Delhi" } });
    expect(findCityByName("Sikar", CITIES)).toBeNull();
  });

  it("snaps suburb names inside a supported city geofence", () => {
    const resolved = resolveSupportedCity({
      detectedCity: "Bandra",
      lat: 19.0596,
      lon: 72.8295,
      cities: CITIES
    });
    expect(resolved.source).toBe("geofence");
    expect(resolved.city?.name).toBe("Mumbai");
  });

  it("reports nearest supported city when outside all geofences", () => {
    const resolved = resolveSupportedCity({
      detectedCity: "Sikar",
      lat: 27.6094,
      lon: 75.1399,
      cities: CITIES
    });
    expect(resolved.city).toBeNull();
    expect(resolved.nearestCity?.name).toBe("Jaipur");

    const issue = formatCityIssue({
      cityName: "Sikar",
      lat: 27.6094,
      lon: 75.1399,
      cities: CITIES
    });
    expect(issue).toContain('"Sikar" is not one of the 4 supported cities.');
    expect(issue).toContain("Nearest supported city is Jaipur");
  });

  it("reports distance and containing city when GPS is outside selected city geofence", () => {
    const issue = formatCityIssue({
      cityName: "Mumbai",
      lat: 28.6139,
      lon: 77.209,
      cities: CITIES
    });
    expect(issue).toContain("outside its 35 km coverage radius");
    expect(issue).toContain("inside Delhi's coverage area");
  });

  it("returns null while city metadata is not loaded", () => {
    expect(formatCityIssue({ cityName: "Sikar", lat: 27.6, lon: 75.1, cities: [] })).toBeNull();
  });
});
