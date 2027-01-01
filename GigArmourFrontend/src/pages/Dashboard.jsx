import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import {
  ArrowRight,
  CloudRain,
  Droplets,
  Eye,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Thermometer,
  Wind
} from "lucide-react";

import api from "../api/axios";
import { getAccurateLocation } from "../utils/location";
import Navbar from "../components/Navbar";
import ProfileCard from "../components/ProfileCard";
import ClaimCard from "../components/ClaimCard";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import usePolicyMeta from "../hooks/usePolicyMeta";

const tierStyles = {
  low: "bg-orange-50 text-[#c2410c] ring-1 ring-orange-200 dark:bg-[#ea580c]/15 dark:text-[#fb923c] dark:ring-orange-500/30",
  medium: "bg-zinc-100 text-zinc-700 ring-1 ring-zinc-300 dark:bg-zinc-500/15 dark:text-zinc-200 dark:ring-zinc-600",
  high: "bg-rose-50 text-rose-700 ring-1 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30"
};

const tierBarStyles = {
  low: "bg-[#ea580c]",
  medium: "bg-zinc-500 dark:bg-zinc-400",
  high: "bg-rose-500 dark:bg-rose-400"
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
  if (!value) return "--";
  return new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short"
  });
};

const Dashboard = () => {
  const { user } = useAuth();
  const { isDark } = useTheme();
  const { meta: policyMeta, loading: metaLoading, error: metaError, retry: retryMeta } = usePolicyMeta();
  const [profileUser, setProfileUser] = useState(user || null);
  const [activePolicy, setActivePolicy] = useState(null);
  const [claims, setClaims] = useState([]);
  const [riskProfile, setRiskProfile] = useState(null);
  const [availablePlans, setAvailablePlans] = useState([]);
  const [defaultPlanKey, setDefaultPlanKey] = useState("silver");
  const [loading, setLoading] = useState(true);
  const [isChecking, setIsChecking] = useState(false);
  const [weatherSnapshot, setWeatherSnapshot] = useState(null);

  useEffect(() => {
    let isMounted = true;
    let requestInFlight = false;

    const fetchData = async () => {
      if (requestInFlight) return;
      requestInFlight = true;
      try {
        const [policyRes, claimsRes, riskRes, meRes] = await Promise.all([
          api.get("/policies/active"),
          api.get("/claims/my-claims"),
          api.get("/auth/risk-profile"),
          api.get("/auth/me")
        ]);

        if (!isMounted) return;

        const policyData = policyRes.data?.policy;
        setActivePolicy(policyData?._id ? policyData : null);

        const meUser = meRes.data?.user || null;
        setClaims(claimsRes.data?.claims || claimsRes.data || []);
        setRiskProfile(riskRes.data?.riskProfile || riskRes.data || null);
        setProfileUser(meUser);

      } catch (error) {
        console.error("Dashboard fetch error:", error);
      } finally {
        if (isMounted) setLoading(false);
        requestInFlight = false;
      }
    };

    fetchData();
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") fetchData();
    }, 15000);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") fetchData();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    const plans = policyMeta?.plans || [];
    if (plans.length > 0) {
      setAvailablePlans(plans);
      setDefaultPlanKey(policyMeta.defaultPlan || plans[0]?.name || "silver");
    }
  }, [policyMeta]);

  const riskTier = riskProfile?.riskTier || "medium";
  const weeklyPremium = activePolicy?.premium ?? riskProfile?.weeklyPremium;
  const locationLabel =
    profileUser?.location?.lat && profileUser?.location?.lon
      ? `${profileUser.location.lat.toFixed(4)}, ${profileUser.location.lon.toFixed(4)}`
      : profileUser?.city || "Not captured yet";

  const coverageRows = useMemo(() => {
    let baseCoverage;
    if (activePolicy?._id && activePolicy?.coverageDetails) {
      baseCoverage = activePolicy.coverageDetails;
    } else {
      const defaultPlan =
        availablePlans.find((p) => p.name === defaultPlanKey) || availablePlans[0];
      baseCoverage = defaultPlan?.coverageDetails || {};
    }

    return Object.entries(baseCoverage).map(([key, details]) => ({
      key,
      label: details?.label || formatLabel(key),
      ...(triggerIcons[key] || {
        icon: ShieldCheck,
        accent: "bg-zinc-100 text-zinc-700 dark:bg-white/10 dark:text-zinc-200"
      }),
      threshold: details?.threshold,
      unit: details?.unit,
      payout: details?.payout
    }));
  }, [activePolicy, availablePlans, defaultPlanKey]);

  const recentClaims = claims.slice(0, 5);
  const defaultPlan = availablePlans.find((plan) => plan.name === defaultPlanKey);
  const riderCity = (policyMeta?.cities || []).find(
    (city) =>
      city.name.toLowerCase() ===
      String(profileUser?.city || riskProfile?.city || "").toLowerCase()
  );
  const selectedPlanPremium =
    riderCity && defaultPlan
      ? Math.round(riderCity.weeklyPremiumInr * (defaultPlan.premiumMultiplier ?? 1))
      : defaultPlan?.weeklyPrice ?? weeklyPremium;

  const handleWeatherCheck = async () => {
    setIsChecking(true);
    try {
      const coords = await getAccurateLocation();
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
  const riskScore = Math.max(0, Math.min(100, Number(riskProfile?.riskScore) || 0));

  return (
    <div className={`${isDark ? "precision-shell" : ""} min-h-screen text-zinc-900 dark:text-zinc-100`}>
      <Navbar />

      <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-5 py-8 sm:px-6">
        {metaLoading && (
          <p className="text-sm text-zinc-500">Loading city and plan details…</p>
        )}
        {metaError && (
          <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            <span>Unable to load current city and plan details.</span>
            <button type="button" onClick={retryMeta} className="font-semibold underline">
              Retry
            </button>
          </div>
        )}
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
                  Rider portal
                </p>
                <h1 className="font-display mt-1 text-2xl font-bold text-zinc-950 dark:text-white sm:text-3xl">
                  Coverage{" "}
                  <span
                    className={
                      activePolicy
                        ? "text-[#c2410c] dark:text-[#fb923c]"
                        : "text-zinc-500 dark:text-zinc-400"
                    }
                  >
                    {policyStatus}
                  </span>
                </h1>
              </div>

              <span
                className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold ring-1 ${
                  activePolicy
                    ? "bg-orange-50 text-[#c2410c] ring-orange-200 dark:bg-[#ea580c]/15 dark:text-[#fb923c] dark:ring-orange-500/30"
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
              {activePolicy ? (
                <div className="space-y-5">
                  <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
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
                        Premium
                      </p>
                      <p className="font-display tabular-nums mt-2 text-base font-bold text-zinc-950 dark:text-white">
                        ₹{activePolicy.premium ?? weeklyPremium ?? "--"}/week
                      </p>
                    </div>
                    <div className="rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-4 dark:border-white/10 dark:bg-zinc-950/50">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        Risk
                      </p>
                      <p className="font-display mt-2 text-base font-bold capitalize text-zinc-950 dark:text-white">
                        {activePolicy.riskTier || riskTier}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-orange-200 bg-orange-50 p-4 dark:border-orange-500/30 dark:bg-[#ea580c]/10">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#c2410c] dark:text-[#fb923c]">
                        Plan
                      </p>
                      <p className="font-display mt-2 text-base font-bold capitalize text-[#c2410c] dark:text-white">
                        {activePolicy?.plan || "--"}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-xs dark:border-zinc-800 dark:bg-[#0b0c0e]">
                    <span className="text-zinc-600 dark:text-zinc-300">
                      {activePolicy.paymentMethod === "manual_upi"
                        ? "Paid via UPI"
                        : activePolicy.razorpayPaymentId
                          ? "Paid via Razorpay"
                          : "Weekly cover active"}
                    </span>
                    <Link
                      to="/policy"
                      className="inline-flex items-center gap-1 font-semibold text-[#c2410c] hover:underline dark:text-[#fb923c]"
                    >
                      Manage policy
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-zinc-950 dark:text-white">
                        Choose plan
                      </h2>
                    </div>
                  </div>

                  <div className="grid gap-3.5 md:grid-cols-3">
                    {loading
                      ? Array.from({ length: 3 }).map((_, i) => (
                          <div key={i} className="h-44 animate-pulse rounded-2xl bg-zinc-100 dark:bg-zinc-800" />
                        ))
                      : availablePlans.map((plan) => {
                          const isRecommended = plan.name === defaultPlanKey;
                          const price = riderCity
                            ? Math.round(riderCity.weeklyPremiumInr * (plan.premiumMultiplier ?? 1))
                            : plan.weeklyPrice ?? null;
                          const payouts = Object.values(plan.coverageDetails || {}).map(
                            (d) => d?.payout || 0
                          );
                          const maxPayout = payouts.length > 0 ? Math.max(...payouts) : 0;

                          return (
                            <div
                              key={plan.name}
                              className={`flex flex-col rounded-2xl border p-5 transition-all ${
                                isRecommended
                                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-[#f97316] dark:bg-zinc-900"
                                  : "border-zinc-200 bg-white text-zinc-900 dark:border-zinc-800 dark:bg-[#131519] dark:text-zinc-100"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold uppercase tracking-[0.15em] opacity-80">
                                  {plan.label}
                                </span>
                                {isRecommended && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[#ea580c]/20 px-2 py-0.5 text-[10px] font-semibold text-[#fb923c]">
                                    <Sparkles className="h-2.5 w-2.5" />
                                    Popular
                                  </span>
                                )}
                              </div>
                              <p className="font-display tabular-nums mt-3 text-2xl font-bold">
                                {price != null ? `₹${price}` : "—"}
                                <span
                                  className={`ml-1 text-xs font-normal ${
                                    isRecommended ? "text-zinc-300" : "text-zinc-500 dark:text-zinc-400"
                                  }`}
                                >
                                  /week
                                </span>
                              </p>
                              <p
                                className={`mt-3 text-[11px] font-semibold ${
                                  isRecommended ? "text-[#fb923c]" : "text-zinc-500 dark:text-zinc-400"
                                }`}
                              >
                                {Object.keys(plan.coverageDetails || {}).length} triggers · up to ₹{maxPayout}
                              </p>
                              <Link
                                to={`/policy?plan=${plan.name}`}
                                className={`mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-3.5 py-2.5 text-xs font-semibold transition ${
                                  isRecommended
                                    ? "bg-[#ea580c] text-white hover:bg-[#c2410c]"
                                    : "bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                                }`}
                              >
                                Buy {plan.label}
                                <ArrowRight className="h-3.5 w-3.5" />
                              </Link>
                            </div>
                          );
                        })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Risk Profile Card */}
          <div className="card-premium flex flex-col justify-between p-6 dark:border-zinc-800 dark:bg-[#0f1115]">
            <div className="relative z-10">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">Risk Profile</h2>
                {loading ? (
                  <div className="h-6 w-16 animate-pulse rounded-full bg-zinc-200 dark:bg-white/10" />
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

              <div className="mt-6 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 dark:border-white/10 dark:bg-white/[0.06] dark:backdrop-blur-md">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-500 dark:text-zinc-400">
                  {activePolicy ? "Premium" : "Quote"}
                </p>
                {loading ? (
                  <div className="mt-2 h-8 w-28 animate-pulse rounded-full bg-zinc-200 dark:bg-white/10" />
                ) : (
                  <p className="font-display tabular-nums mt-1.5 text-3xl font-bold text-zinc-950 dark:text-white">
                    ₹
                    {activePolicy?.premium ?? selectedPlanPremium ?? "--"}
                    <span className="ml-1 text-sm font-normal text-zinc-500 dark:text-zinc-400">/week</span>
                  </p>
                )}
              </div>

              <div className="mt-6">
                <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-300">
                  <span className="font-medium">
                    {riskProfile?.city || profileUser?.city || "City"}
                  </span>
                  <span className="tabular-nums font-bold text-zinc-950 dark:text-white">{riskScore}/100</span>
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      tierBarStyles[riskTier] || tierBarStyles.medium
                    }`}
                    style={{ width: `${riskScore}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="relative z-10 mt-6 flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#c2410c] dark:text-[#fb923c]" />
              <span className="tabular-nums truncate">{locationLabel}</span>
            </div>
          </div>
        </section>

        {/* Active Coverage & Live Weather Check */}
        <section className="card-premium overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-100 px-6 py-5 dark:border-white/10 sm:px-7">
            <div>
              <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                {activePolicy ? "Coverage" : "Payout preview"}
              </h2>
            </div>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleWeatherCheck}
              disabled={loading || isChecking}
            >
              <RefreshCw
                className={`h-4 w-4 text-[#c2410c] dark:text-[#fb923c] ${
                  isChecking || loading ? "animate-spin" : ""
                }`}
              />
              {isChecking ? "Checking..." : loading ? "Loading..." : "Check weather"}
            </button>
          </div>

          <div className="p-6 sm:p-7">
            {weatherSnapshot && (
              <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    label: "Rain",
                    value: `${weatherSnapshot.rainIntensity?.toFixed(2) ?? "--"} mm/hr`,
                    icon: CloudRain,
                    accent: "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200"
                  },
                  {
                    label: "Heat",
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
                    label: "AQI",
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
                    <th className="px-3 py-3 sm:px-5 sm:py-3.5">Trigger</th>
                    <th className="px-3 py-3 sm:px-5 sm:py-3.5">Threshold</th>
                    <th className="whitespace-nowrap px-3 py-3 text-right sm:px-5 sm:py-3.5">Payout</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 bg-white dark:divide-white/5 dark:bg-transparent">
                  {coverageRows.map((row) => {
                    const Icon = row.icon;
                    return (
                      <tr key={row.key} className="transition hover:bg-zinc-50/60 dark:hover:bg-white/[0.03]">
                        <td className="px-3 py-3 sm:px-5 sm:py-3.5">
                          <div className="flex items-center gap-2 sm:gap-3">
                            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg sm:h-8 sm:w-8 ${row.accent}`}>
                              <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                            </span>
                            <span className="text-xs font-semibold text-zinc-900 dark:text-white sm:text-sm">
                              {row.label}
                            </span>
                          </div>
                        </td>
                        <td className="tabular-nums whitespace-nowrap px-3 py-3 text-xs text-zinc-600 dark:text-zinc-300 sm:px-5 sm:py-3.5 sm:text-sm">
                          {row.threshold} {row.unit}
                        </td>
                        <td className="tabular-nums whitespace-nowrap px-3 py-3 text-right font-display text-sm font-bold text-zinc-950 dark:text-white sm:px-5 sm:py-3.5 sm:text-base">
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

        <section className="card-premium p-6 sm:p-7">
          <div className="mb-5 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                Claims
              </h2>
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
                <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">
                  No claims yet.
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  When weather crosses a trigger threshold in your zone, claims appear here automatically.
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
