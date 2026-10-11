import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import {
  ArrowRight,
  Check,
  CloudRain,
  Droplets,
  Eye,
  LocateFixed,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Thermometer,
  Wind
} from "lucide-react";

import api from "../api/axios";
import { formatAccuracy, getAccurateLocation, reverseGeocode as reverseGeocodeCoords } from "../utils/location";
import Navbar from "../components/Navbar";
import ProfileCard from "../components/ProfileCard";
import WeatherTriggerPanel from "../components/WeatherTriggerPanel";
import ClaimCard from "../components/ClaimCard";
import { useAuth } from "../context/AuthContext";

const tierStyles = {
  low: "bg-[#ea580c]/15 text-[#fb923c] ring-1 ring-orange-200",
  medium: "bg-zinc-500/15 text-zinc-200 ring-1 ring-zinc-600",
  high: "bg-zinc-800 text-zinc-100 ring-1 ring-zinc-600"
};

const tierBarStyles = {
  low: "bg-[#ea580c]",
  medium: "bg-zinc-500",
  high: "bg-zinc-300"
};

const planAccent = {
  bronze: {
    selected: "border-zinc-900 dark:border-[#f97316] bg-zinc-900 border-[#ea580c] text-white shadow-sm dark:bg-zinc-900 dark:border-[#f97316] dark:text-white",
    idle: "border-zinc-300 bg-white border-zinc-200 hover:border-zinc-400 text-zinc-900 dark:border-zinc-800 dark:bg-[#131519] dark:hover:border-zinc-600 dark:text-zinc-100",
    tag: "bg-zinc-100 text-zinc-800 dark:bg-zinc-500/20 dark:text-zinc-200"
  },
  silver: {
    selected: "border-zinc-950 bg-zinc-900 border-[#ea580c] text-white shadow-sm dark:bg-zinc-900 dark:border-[#f97316] dark:text-white",
    idle: "border-zinc-200 bg-white border-zinc-200 hover:border-zinc-400 text-zinc-900 dark:border-zinc-800 dark:bg-[#131519] dark:hover:border-zinc-600 dark:text-zinc-100",
    tag: "bg-orange-50 text-[#c2410c] dark:bg-[#ea580c]/20 dark:text-[#fb923c]"
  },
  diamond: {
    selected: "border-zinc-900 dark:border-[#f97316] bg-zinc-900 border-[#ea580c] text-white shadow-sm dark:bg-zinc-900 dark:border-[#f97316] dark:text-white",
    idle: "border-zinc-300 bg-white border-zinc-200 hover:border-zinc-400 text-zinc-900 dark:border-zinc-800 dark:bg-[#131519] dark:hover:border-zinc-600 dark:text-zinc-100",
    tag: "bg-zinc-100 text-zinc-800 dark:bg-zinc-500/20 dark:text-zinc-200"
  }
};

const triggerIcons = {
  heavy_rain: { icon: CloudRain, accent: "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200" },
  extreme_heat: { icon: Thermometer, accent: "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200" },
  flood_risk: { icon: Droplets, accent: "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200" },
  low_visibility: { icon: Eye, accent: "bg-zinc-100 text-zinc-700 dark:bg-white/10 dark:text-zinc-200" },
  aqi_spike: { icon: Wind, accent: "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200" }
};

const formatLabel = (key) =>
  String(key || "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

const formatDate = (value) => {
  if (!value) {
    return "--";
  }
  const date = new Date(value);
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short"
  });
};

const Dashboard = () => {
  const { user } = useAuth();
  const [profileUser, setProfileUser] = useState(user || null);
  const [activePolicy, setActivePolicy] = useState(null);
  const [claims, setClaims] = useState([]);
  const [riskProfile, setRiskProfile] = useState(null);
  const [estimatedPremium, setEstimatedPremium] = useState(null);
  const [loading, setLoading] = useState(true);
  const [calculatingPremium, setCalculatingPremium] = useState(false);
  const [isBuying, setIsBuying] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [weatherSnapshot, setWeatherSnapshot] = useState(null);
  const [availablePlans, setAvailablePlans] = useState([]);
  const [platformOptions, setPlatformOptions] = useState([]);
  const [defaultPlanKey, setDefaultPlanKey] = useState("");
  const [policyForm, setPolicyForm] = useState({
    city: "",
    pincode: "",
    platform: "",
    averageDailyDeliveries: "",
    workHoursPerDay: "",
    plan: ""
  });
  const [isLocatingPolicy, setIsLocatingPolicy] = useState(false);
  const [detectedCoords, setDetectedCoords] = useState(null);
  const [detectedAccuracy, setDetectedAccuracy] = useState(null);

  useEffect(() => {
    let isMounted = true;

    const fetchData = async () => {
      try {
        const [policyRes, claimsRes, riskRes, meRes, metaRes] = await Promise.all([
          api.get("/policies/active"),
          api.get("/claims/my-claims"),
          api.get("/auth/risk-profile"),
          api.get("/auth/me"),
          api.get("/policies/meta")
        ]);

        if (!isMounted) {
          return;
        }

        const policyData = policyRes.data?.policy;
        setActivePolicy(policyData?._id ? policyData : null);

        const meUser = meRes.data?.user || null;
        setClaims(claimsRes.data?.claims || claimsRes.data || []);
        setRiskProfile(riskRes.data?.riskProfile || riskRes.data || null);
        setProfileUser(meUser);

        const meta = metaRes.data || {};
        setAvailablePlans(meta.plans || []);
        setPlatformOptions(meta.platforms || []);
        setDefaultPlanKey(meta.defaultPlan || meta.plans?.[0]?.name || "");

        setPolicyForm((prev) => ({
          ...prev,
          city: prev.city || meUser?.city || "",
          pincode: prev.pincode || meUser?.pincode || "",
          platform: prev.platform || meUser?.platform || meta.platforms?.[0] || "",
          averageDailyDeliveries:
            prev.averageDailyDeliveries ||
            (meUser?.averageDailyDeliveries != null ? String(meUser.averageDailyDeliveries) : ""),
          workHoursPerDay:
            prev.workHoursPerDay ||
            (meUser?.workHoursPerDay != null ? String(meUser.workHoursPerDay) : ""),
          plan: prev.plan || meta.defaultPlan || meta.plans?.[0]?.name || ""
        }));
      } catch (error) {
        console.error("Dashboard fetch error:", error);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    fetchData();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const calculateEstimatedPremium = async () => {
      if (!policyForm.city || !policyForm.plan || activePolicy) {
        setEstimatedPremium(null);
        return;
      }

      setCalculatingPremium(true);
      try {
        const response = await api.post("/policies/estimate-premium", {
          city: policyForm.city,
          plan: policyForm.plan
        });
        setEstimatedPremium(response.data?.weeklyPremium ?? null);
      } catch (error) {
        console.error("Failed to calculate estimated premium:", error);
      } finally {
        setCalculatingPremium(false);
      }
    };

    const debounceTimer = setTimeout(() => {
      calculateEstimatedPremium();
    }, 400);

    return () => clearTimeout(debounceTimer);
  }, [policyForm.city, policyForm.plan, availablePlans, activePolicy]);

  const riskTier = riskProfile?.riskTier || "medium";
  const weeklyPremium = activePolicy?.premium ?? riskProfile?.weeklyPremium;
  const locationLabel =
    profileUser?.location?.lat && profileUser?.location?.lon
      ? `${profileUser.location.lat.toFixed(4)}, ${profileUser.location.lon.toFixed(4)}`
      : "Not captured yet";

  const coverageRows = useMemo(() => {
    let baseCoverage;
    if (activePolicy?._id && activePolicy?.coverageDetails) {
      baseCoverage = activePolicy.coverageDetails;
    } else {
      const defaultPlan =
        availablePlans.find((p) => p.name === (policyForm.plan || defaultPlanKey)) ||
        availablePlans[0];
      baseCoverage = defaultPlan?.coverageDetails || {};
    }

    return Object.entries(baseCoverage).map(([key, details]) => ({
      key,
      label: details?.label || formatLabel(key),
      ...(triggerIcons[key] || { icon: ShieldCheck, accent: "bg-zinc-100 text-zinc-700 dark:bg-white/10 dark:text-zinc-200" }),
      threshold: details?.threshold,
      unit: details?.unit,
      payout: details?.payout
    }));
  }, [activePolicy, availablePlans, policyForm.plan, defaultPlanKey]);

  const selectedPlan =
    availablePlans.find((p) => p.name === policyForm.plan) ||
    availablePlans.find((p) => p.name === defaultPlanKey) ||
    availablePlans[0];
  const selectedPlanConfig = selectedPlan || {};
  const selectedPlanRows = Object.entries(selectedPlanConfig.coverageDetails || {}).map(
    ([key, details]) => ({
      key,
      label: details?.label || formatLabel(key),
      threshold: details?.threshold,
      unit: details?.unit,
      payout: details?.payout
    })
  );

  const recentClaims = claims.slice(0, 5);

  const handlePolicyChange = (event) => {
    const { name, value } = event.target;
    setPolicyForm((prev) => ({
      ...prev,
      [name]: value
    }));
  };

  const getBrowserLocation = () => getAccurateLocation();

  const reverseGeocode = (coords) =>
    reverseGeocodeCoords(coords.latitude, coords.longitude);

  const fetchActivePolicy = async () => {
    try {
      const response = await api.get("/policies/active");
      const policyData = response.data?.policy;
      setActivePolicy(policyData?._id ? policyData : null);
    } catch (error) {
      console.error("Error fetching active policy:", error);
    }
  };

  const handleDetectPolicyLocation = async () => {
    setIsLocatingPolicy(true);
    try {
      const coords = await getBrowserLocation();
      setDetectedCoords({ lat: coords.latitude, lon: coords.longitude });
      setDetectedAccuracy(coords.accuracy ?? null);

      const geo = await reverseGeocode(coords).catch(() => ({ city: "", pincode: "" }));
      setPolicyForm((prev) => ({
        ...prev,
        city: geo.city || prev.city,
        pincode: geo.pincode || prev.pincode
      }));

      const accLabel = formatAccuracy(coords.accuracy);
      toast.success(
        geo.city
          ? `Detected ${geo.city}${geo.pincode ? ` (${geo.pincode})` : ""}${accLabel ? ` · ${accLabel}` : ""}`
          : accLabel
            ? `Location detected (${accLabel})`
            : "Location detected"
      );
    } catch (error) {
      toast.error(
        error?.message?.includes("denied")
          ? "Allow location permission to auto-detect your city"
          : "Unable to detect location. Turn on GPS/Wi-Fi and retry."
      );
    } finally {
      setIsLocatingPolicy(false);
    }
  };

  const handleBuyCoverage = async () => {
    setIsBuying(true);
    try {
      if (
        !policyForm.platform ||
        policyForm.averageDailyDeliveries === "" ||
        policyForm.workHoursPerDay === "" ||
        !policyForm.plan
      ) {
        toast.error("Fill all required fields before buying coverage");
        setIsBuying(false);
        return;
      }

      const coords = detectedCoords
        ? { latitude: detectedCoords.lat, longitude: detectedCoords.lon }
        : await getBrowserLocation();
      let city = policyForm.city;
      let pincode = policyForm.pincode;

      if (!city || !pincode) {
        try {
          const geo = await reverseGeocode(coords);
          city = city || geo.city;
          pincode = pincode || geo.pincode;
          setDetectedCoords({ lat: coords.latitude, lon: coords.longitude });
          setDetectedAccuracy(coords.accuracy ?? null);
          setPolicyForm((prev) => ({
            ...prev,
            city: city || prev.city,
            pincode: pincode || prev.pincode
          }));
        } catch (geoError) {
          console.warn("Reverse geocode failed:", geoError.message);
        }
      }

      if (!city || !pincode) {
        toast.error("Tap Detect Location first so we can verify your city and pincode.");
        setIsBuying(false);
        return;
      }

      const payload = {
        ...policyForm,
        city,
        pincode,
        averageDailyDeliveries: Number(policyForm.averageDailyDeliveries),
        workHoursPerDay: Number(policyForm.workHoursPerDay),
        lat: coords.latitude,
        lon: coords.longitude
      };

      const res = await api.post("/policies/purchase", payload);
      const policy = res.data?.policy || res.data;
      setActivePolicy(policy?._id ? policy : null);
      toast.success(`Coverage active! ₹${policy?.premium ?? "--"} deducted.`);
      await fetchActivePolicy();
    } catch (error) {
      const message = error?.message?.includes("Geolocation")
        ? "Location permission required"
        : error.response?.data?.message || "Purchase failed. Try again.";
      toast.error(message);
    } finally {
      setIsBuying(false);
    }
  };

  const handleWeatherCheck = async () => {
    setIsChecking(true);
    try {
      const coords = await getBrowserLocation();
      const res = await api.post("/claims/manual-check", {
        lat: coords.latitude,
        lon: coords.longitude
      });
      if (res.data.triggered) {
        toast.success(
          `Disruption detected! Claim filed for ₹${res.data.claims[0].payoutAmount}`
        );
        const claimsRes = await api.get("/claims/my-claims");
        setClaims(claimsRes.data?.claims || claimsRes.data || []);
      } else {
        toast.success(res.data.message);
      }

      setWeatherSnapshot(res.data.weatherSnapshot);
    } catch (error) {
      const message = error?.message?.includes("Geolocation")
        ? "Location permission required"
        : "Weather check failed. Check your connection.";
      toast.error(message);
    } finally {
      setIsChecking(false);
    }
  };

  const policyStatus = activePolicy ? "Active" : "Inactive";
  const planSelectionDisabled = Boolean(activePolicy);
  const riskScore = Math.max(0, Math.min(100, Number(riskProfile?.riskScore) || 0));

  return (
    <div className="min-h-screen text-zinc-900 dark:text-zinc-100">
      <Navbar />

      <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-5 py-8 sm:px-6">
        <ProfileCard
          profileUser={profileUser}
          onProfileUpdated={(updatedUser) =>
            setProfileUser((prev) => (updatedUser ? { ...prev, ...updatedUser } : prev))
          }
        />

        {/* Top Hero Grid */}
        <section className="grid gap-6 lg:grid-cols-[1.45fr_0.55fr]">
          <div className="card-premium overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-100 px-6 py-5 dark:border-white/10 sm:px-7">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-400">
                  Welcome back, {profileUser?.name || user?.name || "Rider"}
                </p>
                <h1 className="font-display mt-1 text-2xl font-bold text-zinc-950 dark:text-white sm:text-3xl">
                  Your GigArmour is{" "}
                  <span className={activePolicy ? "text-[#c2410c] dark:text-[#fb923c]" : "text-zinc-500 dark:text-zinc-400"}>
                    {policyStatus}
                  </span>
                </h1>
              </div>

              <span
                className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold ring-1 ${
                  activePolicy
                    ? "bg-orange-50 text-[#c2410c] ring-orange-200 dark:bg-[#ea580c]/15 dark:text-[#fb923c] dark:ring-orange-200"
                    : "bg-zinc-100 text-zinc-600 ring-zinc-200 dark:bg-white/10 dark:text-zinc-300 dark:ring-white/15"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    activePolicy ? "animate-pulse bg-[#ea580c]" : "bg-zinc-400"
                  }`}
                />
                {policyStatus}
              </span>
            </div>

            <div className="p-6">
              <div className="grid gap-3.5 md:grid-cols-3">
                {availablePlans.map((plan) => {
                  const isSelected = (activePolicy?.plan || policyForm.plan) === plan.name;
                  const accent = planAccent[plan.name] || planAccent.silver;
                  return (
                    <button
                      key={plan.name}
                      type="button"
                      onClick={() => {
                        if (!planSelectionDisabled) {
                          setPolicyForm((prev) => ({ ...prev, plan: plan.name }));
                        }
                      }}
                      disabled={planSelectionDisabled}
                      className={`group relative rounded-2xl border p-4 text-left transition-all duration-200 ${
                        isSelected ? accent.selected : accent.idle
                      } ${planSelectionDisabled ? "cursor-not-allowed opacity-75" : "hover:-translate-y-0.5"}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs font-bold uppercase tracking-[0.15em] ${
                            isSelected ? "text-white/80 dark:text-zinc-300" : "text-zinc-500 dark:text-zinc-400"
                          }`}
                        >
                          {plan.label}
                        </span>
                        {isSelected && (
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#ea580c] text-white">
                            <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                          </span>
                        )}
                      </div>
                      <p
                        className={`mt-2.5 text-xs leading-relaxed ${
                          isSelected ? "text-zinc-200 dark:text-zinc-200" : "text-zinc-600 dark:text-zinc-300"
                        }`}
                      >
                        {plan.description}
                      </p>
                      <div
                        className={`mt-3.5 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          isSelected ? "bg-white/15 text-white dark:bg-white/10 dark:text-zinc-100" : accent.tag
                        }`}
                      >
                        <Sparkles className="h-3 w-3" />
                        {Object.keys(plan.coverageDetails || {}).length} triggers
                      </div>
                    </button>
                  );
                })}
              </div>

              {planSelectionDisabled && (
                <p className="mt-3 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Locked while policy is active.
                </p>
              )}

              {activePolicy ? (
                <div className="mt-6 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-4 dark:border-white/10 dark:bg-zinc-950/50">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Week Range
                    </p>
                    <p className="font-display mt-2 text-base font-bold text-zinc-950 dark:text-white">
                      {formatDate(activePolicy.weekStartDate)} – {formatDate(activePolicy.weekEndDate)}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-4 dark:border-white/10 dark:bg-zinc-950/50">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Premium Paid
                    </p>
                    {loading ? (
                      <div className="mt-2 h-6 w-20 animate-pulse rounded-full bg-zinc-200 dark:bg-white/10" />
                    ) : (
                      <p className="font-display tabular-nums mt-2 text-base font-bold text-zinc-950 dark:text-white">
                        ₹{activePolicy.premium ?? weeklyPremium ?? "--"}/week
                      </p>
                    )}
                  </div>
                  <div className="rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-4 dark:border-white/10 dark:bg-zinc-950/50">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Risk Tier
                    </p>
                    {loading ? (
                      <div className="mt-2 h-6 w-20 animate-pulse rounded-full bg-zinc-200 dark:bg-white/10" />
                    ) : (
                      <p className="font-display mt-2 text-base font-bold capitalize text-zinc-950 dark:text-white">
                        {activePolicy.riskTier || riskTier}
                      </p>
                    )}
                  </div>
                  <div className="rounded-2xl border border-orange-200 bg-orange-50 p-4 dark:border-orange-200 dark:bg-[#ea580c]/10">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#c2410c] dark:text-[#fb923c]">
                      Active Plan
                    </p>
                    <p className="font-display mt-2 text-base font-bold capitalize text-[#c2410c] dark:text-white">
                      {activePolicy?.plan || "--"}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="mt-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3.5 dark:border-zinc-800 dark:bg-[#0b0c0e]">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#ea580c]" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
                          {policyForm.city
                            ? `${policyForm.city}${policyForm.pincode ? ` · ${policyForm.pincode}` : ""}`
                            : "Location not detected yet"}
                        </p>
                        <p className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                          {detectedCoords
                            ? `${detectedCoords.lat.toFixed(5)}, ${detectedCoords.lon.toFixed(5)}${detectedAccuracy != null ? ` · ${formatAccuracy(detectedAccuracy)}` : ""}`
                            : "Auto-detected via GPS"}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleDetectPolicyLocation}
                      disabled={isLocatingPolicy}
                      className="btn-secondary shrink-0 px-3.5 py-2 text-xs"
                    >
                      <LocateFixed className={`h-3.5 w-3.5 text-[#ea580c] ${isLocatingPolicy ? "animate-pulse" : ""}`} />
                      {isLocatingPolicy
                        ? "Detecting..."
                        : policyForm.city
                          ? "Re-detect location"
                          : "Detect location"}
                    </button>
                  </div>
                  <select
                    className="input-premium"
                    name="platform"
                    value={policyForm.platform}
                    onChange={handlePolicyChange}
                  >
                    <option value="">Select platform</option>
                    {platformOptions.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                  <div className="grid gap-3.5 md:grid-cols-2">
                    <input
                      className="input-premium"
                      name="averageDailyDeliveries"
                      type="number"
                      min="0"
                      placeholder="Avg daily deliveries"
                      value={policyForm.averageDailyDeliveries}
                      onChange={handlePolicyChange}
                      required
                    />
                    <input
                      className="input-premium"
                      name="workHoursPerDay"
                      type="number"
                      min="0"
                      placeholder="Hours per day"
                      value={policyForm.workHoursPerDay}
                      onChange={handlePolicyChange}
                      required
                    />
                  </div>
                  <button
                    type="button"
                    className="btn-primary w-full py-3.5"
                    onClick={handleBuyCoverage}
                    disabled={isBuying}
                  >
                    {isBuying ? "Activating Coverage..." : "Buy This Week's Coverage"}
                    {!isBuying && <ArrowRight className="h-4 w-4" />}
                  </button>

                  {selectedPlanRows.length > 0 && (
                    <div className="rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-4 dark:border-white/10 dark:bg-zinc-950/50">
                      <p className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                        {selectedPlanConfig.label} Trigger Payouts
                      </p>
                      <div className="mt-3 grid gap-2 text-sm">
                        {selectedPlanRows.map((row) => (
                          <div
                            key={row.key}
                            className="flex items-center justify-between text-zinc-600 dark:text-zinc-300"
                          >
                            <span>
                              {row.label} ·{" "}
                              <span className="tabular-nums text-zinc-400">
                                {row.threshold} {row.unit}
                              </span>
                            </span>
                            <span className="tabular-nums font-semibold text-zinc-900 dark:text-white">
                              ₹{row.payout}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Dark Risk Profile Card */}
          <div className="card-dark flex flex-col justify-between p-6">
            <div className="relative z-10">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-white">Risk Profile</h2>
                {loading ? (
                  <div className="h-6 w-16 animate-pulse rounded-full bg-white/10" />
                ) : (
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${
                      tierStyles[riskTier] || tierStyles.medium
                    }`}
                  >
                    {riskTier}
                  </span>
                )}
              </div>

              <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-md">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                  Weekly Premium
                </p>
                {loading || calculatingPremium ? (
                  <div className="mt-2 h-8 w-28 animate-pulse rounded-full bg-white/10" />
                ) : activePolicy ? (
                  <p className="font-display tabular-nums mt-1.5 text-3xl font-bold text-white">
                    ₹{weeklyPremium ?? "--"}
                    <span className="ml-1 text-sm font-normal text-zinc-400">/week</span>
                  </p>
                ) : policyForm.city ? (
                  <div>
                    <p className="font-display tabular-nums mt-1.5 text-3xl font-bold text-white">
                      ₹{estimatedPremium ?? "--"}
                      <span className="ml-1 text-sm font-normal text-zinc-400">/week</span>
                    </p>
                    <p className="mt-1.5 text-xs text-[#fb923c]">
                      {selectedPlan?.label}
                      {selectedPlan?.premiumMultiplier && selectedPlan.premiumMultiplier !== 1
                        ? ` · ${(selectedPlan.premiumMultiplier * 100).toFixed(0)}% factor`
                        : " · standard"}
                    </p>
                  </div>
                ) : (
                  <p className="font-display mt-1.5 text-xl font-semibold text-zinc-400">
                    Select a city
                  </p>
                )}
              </div>

              <div className="mt-6">
                <div className="flex items-center justify-between text-xs text-zinc-300">
                  <span className="font-medium">
                    {riskProfile?.city || policyForm.city || user?.city || "City"}
                  </span>
                  <span className="tabular-nums font-bold text-white">{riskScore}/100</span>
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      tierBarStyles[riskTier] || tierBarStyles.medium
                    }`}
                    style={{ width: `${riskScore}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="relative z-10 mt-6 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs text-zinc-300">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#fb923c]" />
              <span className="tabular-nums truncate">{locationLabel}</span>
            </div>
          </div>
        </section>

        {/* Active Coverage & Live Weather Check */}
        <section className="card-premium overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-100 px-6 py-5 dark:border-white/10 sm:px-7">
            <div>
              <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                Active Policy Coverage &amp; Live Weather
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                On-demand live GPS weather check.
              </p>
            </div>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleWeatherCheck}
              disabled={loading || isChecking}
            >
              <RefreshCw
                className={`h-4 w-4 text-[#c2410c] dark:text-[#fb923c] ${
                  isChecking ? "animate-spin" : ""
                }`}
              />
              {isChecking ? "Checking..." : "Check My Weather Now"}
            </button>
          </div>

          <div className="p-6 sm:p-7">
            {weatherSnapshot && (
              <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    label: "Rain Intensity",
                    value: `${weatherSnapshot.rainIntensity?.toFixed(2) ?? "--"} mm/hr`,
                    icon: CloudRain,
                    accent: "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200"
                  },
                  {
                    label: "Temperature",
                    value: `${weatherSnapshot.temperature?.toFixed(1) ?? "--"} °C`,
                    icon: Thermometer,
                    accent: "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200"
                  },
                  {
                    label: "Visibility",
                    value: `${Math.round(weatherSnapshot.visibility ?? 0)} m`,
                    icon: Eye,
                    accent: "bg-zinc-100 text-zinc-700 dark:bg-white/10 dark:text-zinc-200"
                  },
                  {
                    label: "Air Quality (AQI)",
                    value: `${Math.round(weatherSnapshot.finalAQI ?? 0)}`,
                    icon: Wind,
                    accent: "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200"
                  }
                ].map(({ label, value, icon: Icon, accent }) => (
                  <div
                    key={label}
                    className="flex items-center gap-3 rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-4 dark:border-white/10 dark:bg-zinc-950/50"
                  >
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${accent}`}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        {label}
                      </p>
                      <p className="font-display tabular-nums mt-0.5 text-lg font-bold text-zinc-950 dark:text-white">
                        {value}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="overflow-x-auto rounded-2xl border border-zinc-200/80 dark:border-white/10">
              <table className="w-full text-left text-sm">
                <thead className="bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-[0.15em] text-zinc-400 dark:bg-zinc-950/60">
                  <tr>
                    <th className="px-5 py-3.5">Trigger</th>
                    <th className="px-5 py-3.5">Threshold</th>
                    <th className="px-5 py-3.5 text-right">Payout</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 bg-white dark:divide-white/5 dark:bg-transparent">
                  {coverageRows.map((row) => {
                    const Icon = row.icon;
                    return (
                      <tr key={row.key} className="transition hover:bg-zinc-50/60 dark:hover:bg-white/[0.03]">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${row.accent}`}>
                              <Icon className="h-4 w-4" />
                            </span>
                            <span className="font-semibold text-zinc-900 dark:text-white">
                              {row.label}
                            </span>
                          </div>
                        </td>
                        <td className="tabular-nums px-5 py-3.5 text-zinc-600 dark:text-zinc-300">
                          {row.threshold} {row.unit}
                        </td>
                        <td className="tabular-nums px-5 py-3.5 text-right font-display text-base font-bold text-zinc-950 dark:text-white">
                          ₹{row.payout}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {profileUser?.role === "admin" && (
          <section className="card-premium p-6 sm:p-7">
            <WeatherTriggerPanel />
          </section>
        )}

        <section className="card-premium p-6 sm:p-7">
          <div className="mb-5 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                Recent Claims
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Latest triggered claims.
              </p>
            </div>
            <Link
              to="/claims"
              className="inline-flex items-center gap-1 text-sm font-semibold text-[#c2410c] hover:text-[#c2410c] dark:text-[#fb923c]"
            >
              View all
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid gap-4">
            {recentClaims.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-200 bg-zinc-50/60 p-8 text-center dark:border-white/10 dark:bg-zinc-950/40">
                <p className="text-sm font-medium text-zinc-600 dark:text-zinc-300">
                  No claims filed yet.
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  Claims auto-trigger on severe weather.
                </p>
              </div>
            ) : (
              recentClaims.map((claim) => <ClaimCard key={claim._id} claim={claim} />)
            )}
          </div>
        </section>
      </main>
    </div>
  );
};

export default Dashboard;
