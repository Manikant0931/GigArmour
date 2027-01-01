import { useCallback, useEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { ArrowRight, Camera, LocateFixed, MapPin } from "lucide-react";

import api from "../api/axios";
import BrandLogo from "../components/BrandLogo";
import ThemeToggle from "../components/ThemeToggle";
import { useAuth } from "../context/AuthContext";
import usePolicyMeta from "../hooks/usePolicyMeta";
import { readAndCompressImage } from "../utils/imageUpload";
import {
  formatAccuracy,
  formatCityIssue,
  getAccurateLocation,
  resolveSupportedCity,
  reverseGeocode
} from "../utils/location";

const Onboarding = () => {
  const { isSignedIn, isOnboarded, isAdmin, clerkUser, refreshProfile } = useAuth();
  const { meta, loading: metaLoading, error: metaError, retry: retryMeta } = usePolicyMeta();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const platformOptions = meta?.platforms || [];
  const metaCities = meta?.cities || [];
  const metaCitiesRef = useRef(metaCities);
  metaCitiesRef.current = metaCities;
  const cityOptions = metaCities.map((city) =>
    typeof city === "string" ? city : city.name
  );
  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    upiId: "",
    city: "",
    pincode: "",
    platform: "",
    averageDailyDeliveries: "",
    workHoursPerDay: "",
    lat: null,
    lon: null
  });
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState(null);
  const [locating, setLocating] = useState(false);
  const [locationAccuracy, setLocationAccuracy] = useState(null);
  const [locationError, setLocationError] = useState("");
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (clerkUser) {
      setFormData((prev) => ({
        ...prev,
        name: prev.name || clerkUser.fullName || clerkUser.firstName || ""
      }));
      setAvatarPreview((prev) => prev || clerkUser.imageUrl || null);
    }
  }, [clerkUser]);

  const detectLocation = useCallback(async (silent = false) => {
    if (!navigator.geolocation) {
      setLocationError("Geolocation is not supported by your browser.");
      return;
    }
    setLocating(true);
    setLocationError("");
    try {
      const coords = await getAccurateLocation();
      const lat = coords.latitude;
      const lon = coords.longitude;
      setLocationAccuracy(coords.accuracy ?? null);
      let detected = { city: "", pincode: "" };
      try {
        detected = await reverseGeocode(lat, lon);
      } catch {
        // Coordinates captured even if reverse geocode is unavailable
      }
      const resolved = detected.city
        ? resolveSupportedCity({
            detectedCity: detected.city,
            lat,
            lon,
            cities: metaCitiesRef.current
          })
        : { city: null };
      const normalizedCity = resolved.city?.name || detected.city;
      setFormData((prev) => ({
        ...prev,
        lat,
        lon,
        city: normalizedCity || prev.city,
        pincode: detected.pincode || prev.pincode
      }));
      setErrors((prev) => ({ ...prev, location: "" }));
      if (!silent) {
        const accLabel = formatAccuracy(coords.accuracy);
        toast.success(
          accLabel ? `Location detected (${accLabel})` : "Location detected"
        );
      }
    } catch (err) {
      const msg = err?.message?.includes("denied")
        ? "Please allow location access so we can detect your work zone."
        : "Unable to get accurate location. Turn on GPS/Wi-Fi and retry.";
      setLocationError(msg);
      if (!silent) toast.error(msg);
    } finally {
      setLocating(false);
    }
  }, []);

  useEffect(() => {
    detectLocation(true);
  }, [detectLocation]);

  useEffect(() => {
    if (!isSignedIn) return;
    if (isAdmin) {
      navigate("/admin", { replace: true });
      return;
    }
    if (isOnboarded) {
      let pendingPlan = null;
      try {
        pendingPlan = sessionStorage.getItem("gigarmour_pending_plan");
      } catch {
        pendingPlan = null;
      }
      navigate(pendingPlan ? `/policy?plan=${encodeURIComponent(pendingPlan)}` : "/dashboard", {
        replace: true
      });
    }
  }, [isSignedIn, isOnboarded, isAdmin, navigate]);

  if (!isSignedIn) {
    return <Navigate to="/login" replace />;
  }

  const handlePhotoChange = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readAndCompressImage(file);
      setAvatarFile(file);
      setAvatarPreview(dataUrl);
      toast.success("Profile photo ready");
    } catch (err) {
      toast.error(err.message);
    }
  };

  const validate = () => {
    const newErrors = {};
    if (!formData.name.trim() || formData.name.trim().length < 2) {
      newErrors.name = "Full name is required";
    }
    if (!formData.phone.trim()) newErrors.phone = "Phone number is required";
    if (!/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(formData.upiId.trim())) {
      newErrors.upiId = "Enter a valid UPI ID";
    }
    const trimmedCity = formData.city.trim();
    if (!trimmedCity) {
      newErrors.city = "City is required";
    } else if (metaCities.length > 0) {
      const cityIssue = formatCityIssue({
        cityName: trimmedCity,
        lat: formData.lat,
        lon: formData.lon,
        cities: metaCities
      });
      if (cityIssue) newErrors.city = cityIssue;
    }
    if (!formData.pincode.trim()) newErrors.pincode = "Pincode is required";
    if (
      !formData.platform ||
      (platformOptions.length > 0 && !platformOptions.includes(formData.platform))
    ) {
      newErrors.platform = "Please select a delivery platform";
    }
    if (formData.averageDailyDeliveries === "" || formData.averageDailyDeliveries == null) {
      newErrors.averageDailyDeliveries = "Average daily deliveries is required";
    } else if (Number(formData.averageDailyDeliveries) <= 0) {
      newErrors.averageDailyDeliveries = "Average daily deliveries must be greater than 0";
    }
    if (formData.workHoursPerDay === "" || formData.workHoursPerDay == null) {
      newErrors.workHoursPerDay = "Work hours per day is required";
    } else if (Number(formData.workHoursPerDay) <= 0 || Number(formData.workHoursPerDay) > 24) {
      newErrors.workHoursPerDay = "Work hours per day must be greater than 0 and at most 24";
    }
    if (formData.lat == null || formData.lon == null) {
      newErrors.location = "Automatic location detection is required";
    }
    setErrors(newErrors);
    return newErrors;
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: "" }));
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const validationErrors = validate();
    const firstError = Object.values(validationErrors)[0];
    if (firstError) {
      toast.error(firstError);
      return;
    }

    const resolvedCity = resolveSupportedCity({
      detectedCity: formData.city.trim(),
      lat: Number(formData.lat),
      lon: Number(formData.lon),
      cities: metaCities
    });
    const canonicalCityName =
      resolvedCity.city && (resolvedCity.source === "name" || resolvedCity.source === "alias")
        ? resolvedCity.city.name
        : formData.city.trim();

    setLoading(true);
    try {
      if (avatarFile && clerkUser?.setProfileImage) {
        try {
          await clerkUser.setProfileImage({ file: avatarFile });
        } catch {
          // Fallback dataUrl is still saved in MongoDB
        }
      }

      await api.post("/auth/onboarding", {
        name: formData.name.trim(),
        ...(avatarPreview?.startsWith("data:image/") ? { avatarUrl: avatarPreview } : {}),
        phone: formData.phone.trim(),
        upiId: formData.upiId.trim(),
        city: canonicalCityName,
        pincode: formData.pincode.trim(),
        platform: formData.platform,
        averageDailyDeliveries: String(formData.averageDailyDeliveries),
        workHoursPerDay: String(formData.workHoursPerDay),
        location: {
          lat: Number(formData.lat),
          lon: Number(formData.lon)
        }
      });

      await refreshProfile();
      toast.success("Rider profile created successfully");
      let pendingPlan = null;
      try {
        pendingPlan = sessionStorage.getItem("gigarmour_pending_plan");
      } catch {
        pendingPlan = null;
      }
      navigate(pendingPlan ? `/policy?plan=${encodeURIComponent(pendingPlan)}` : "/dashboard", {
        replace: true
      });
    } catch (error) {
      const message =
        error.response?.data?.message ||
        error.response?.data?.errors ||
        "Onboarding failed";
      toast.error(typeof message === "string" ? message : "Onboarding failed");
    } finally {
      setLoading(false);
    }
  };

  const errorInputClass = (hasError) =>
    `input-premium ${hasError ? "border-rose-500 focus:border-rose-500 focus:ring-rose-500/15" : ""}`;

  return (
    <div className="min-h-screen px-5 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-2xl">
        <div className="mb-6 flex items-center justify-between">
          <BrandLogo />
          <ThemeToggle />
        </div>

        <div className="card-premium overflow-hidden">
          <div className="border-b border-zinc-200 px-7 py-6 dark:border-zinc-800">
            <h1 className="text-2xl font-bold text-zinc-950 dark:text-white">
              Set up your rider profile
            </h1>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">
              Add your rider details. Location detects automatically.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6 p-7">
            {/* Avatar Upload + Full Name */}
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <div className="relative shrink-0">
                {avatarPreview ? (
                  <img
                    src={avatarPreview}
                    alt="Profile preview"
                    className="h-20 w-20 rounded-full object-cover ring-2 ring-zinc-200 dark:ring-zinc-700"
                  />
                ) : (
                  <div className="flex h-20 w-20 items-center justify-center rounded-full bg-zinc-200 text-xl font-bold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                    {(formData.name || "R").slice(0, 1).toUpperCase()}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-800 shadow-sm hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  title="Upload profile photo"
                >
                  <Camera className="h-4 w-4" />
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  className="hidden"
                />
              </div>

              <div className="flex-1">
                <label className="mb-1.5 block text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  Full Name
                </label>
                <input
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  className={errorInputClass(errors.name)}
                  placeholder="Enter your full name"
                />
                {errors.name && (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {errors.name}
                  </p>
                )}
              </div>
            </div>

            {/* Platform */}
            <div>
              <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                Delivery Platform
              </label>
              <div className="flex flex-wrap gap-2">
                {platformOptions.map((label) => {
                  const selected = formData.platform === label;
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        setFormData((prev) => ({ ...prev, platform: label }));
                        setErrors((prev) => ({ ...prev, platform: "" }));
                      }}
                      className={`rounded-lg border px-4 py-2 text-sm font-semibold transition-colors ${
                        selected
                          ? "border-zinc-900 bg-zinc-900 text-white dark:border-emerald-500 dark:bg-zinc-100 dark:text-zinc-950"
                          : "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {errors.platform && (
                <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                  {errors.platform}
                </p>
              )}
            </div>

            {/* Rider Details */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  Phone Number
                </label>
                <input
                  name="phone"
                  type="tel"
                  value={formData.phone}
                  onChange={handleChange}
                  className={errorInputClass(errors.phone)}
                  placeholder="+91 98765 43210"
                />
                {errors.phone && (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {errors.phone}
                  </p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  UPI ID
                </label>
                <input
                  name="upiId"
                  type="text"
                  autoComplete="off"
                  value={formData.upiId}
                  onChange={handleChange}
                  className={`${errorInputClass(errors.upiId)} font-mono`}
                  placeholder="name@upi"
                />
                {errors.upiId && (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {errors.upiId}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  City
                </label>
                <input
                  name="city"
                  list="onboarding-cities"
                  value={formData.city}
                  onChange={handleChange}
                  className={errorInputClass(errors.city)}
                  placeholder="Auto-filled from GPS"
                />
                <datalist id="onboarding-cities">
                  {cityOptions.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                {metaLoading && (
                  <p className="mt-1 text-xs text-zinc-500">Loading supported cities…</p>
                )}
                {metaError && (
                  <p className="mt-1 flex items-center gap-2 text-xs text-rose-600 dark:text-rose-400">
                    Unable to load supported cities.
                    <button type="button" onClick={retryMeta} className="font-semibold underline">
                      Retry
                    </button>
                  </p>
                )}
                {errors.city && (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {errors.city}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  Pincode
                </label>
                <input
                  name="pincode"
                  value={formData.pincode}
                  onChange={handleChange}
                  className={errorInputClass(errors.pincode)}
                  placeholder="Auto-filled from GPS"
                />
                {errors.pincode && (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {errors.pincode}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  Average Daily Deliveries
                </label>
                <input
                  name="averageDailyDeliveries"
                  type="number"
                  min="1"
                  value={formData.averageDailyDeliveries}
                  onChange={handleChange}
                  className={errorInputClass(errors.averageDailyDeliveries)}
                  placeholder="e.g. 10"
                />
                {errors.averageDailyDeliveries && (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {errors.averageDailyDeliveries}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  Work Hours Per Day
                </label>
                <input
                  name="workHoursPerDay"
                  type="number"
                  min="1"
                  value={formData.workHoursPerDay}
                  onChange={handleChange}
                  className={errorInputClass(errors.workHoursPerDay)}
                  placeholder="e.g. 8"
                />
                {errors.workHoursPerDay && (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {errors.workHoursPerDay}
                  </p>
                )}
              </div>
            </div>

            {/* Automatic GPS Location Status (no manual lat/lon inputs) */}
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-[#0b0c0e]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#c2410c] dark:text-[#fb923c]" />
                  <div>
                    <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                      Automatic GPS Location
                    </p>
                    {formData.lat != null && formData.lon != null ? (
                      <>
                        <p className="font-mono text-xs text-[#c2410c] dark:text-[#fb923c]">
                          Verified: {Number(formData.lat).toFixed(5)}, {Number(formData.lon).toFixed(5)}
                          {formData.city ? ` (${formData.city})` : ""}
                          {locationAccuracy != null ? ` · ${formatAccuracy(locationAccuracy)}` : ""}
                        </p>
                        {locationAccuracy > 2000 && (
                          <p className="mt-1 text-[11px] text-zinc-600 dark:text-zinc-400">
                            Approximate desktop/IP fix — turn on Wi-Fi or use a phone for exact GPS.
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="text-xs text-zinc-600 dark:text-zinc-400">
                        {locating
                          ? "Detecting your live location..."
                          : locationError || "Location not yet detected."}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => detectLocation(false)}
                  disabled={locating}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  <LocateFixed className="h-3.5 w-3.5 text-[#c2410c] dark:text-[#fb923c]" />
                  {locating ? "Detecting..." : "Re-detect location"}
                </button>
              </div>
              {errors.location && (
                <p className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-400">
                  {errors.location}
                </p>
              )}
            </div>

            <button
              type="submit"
              className="btn-primary w-full py-3"
              disabled={loading || locating}
            >
              {loading ? "Saving profile..." : "Complete onboarding"}
              {!loading && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default Onboarding;
