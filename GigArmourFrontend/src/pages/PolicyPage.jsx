import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  CloudRain,
  CreditCard,
  Droplets,
  Eye,
  History,
  LocateFixed,
  MapPin,
  ShieldCheck,
  Sparkles,
  Thermometer,
  Wind
} from "lucide-react";

import api from "../api/axios";
import Navbar from "../components/Navbar";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import usePolicyMeta from "../hooks/usePolicyMeta";
import {
  findCityByName,
  formatAccuracy,
  formatCityIssue,
  getAccurateLocation,
  resolveSupportedCity,
  reverseGeocode
} from "../utils/location";
import { openRazorpayCheckout } from "../utils/razorpay";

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
    month: "short",
    year: "numeric"
  });
};

const PolicyPage = () => {
  const { user } = useAuth();
  const { isDark } = useTheme();
  const { meta: policyMeta, loading: metaLoading, error: metaError, retry: retryMeta } = usePolicyMeta();
  const [searchParams] = useSearchParams();
  const [activePolicy, setActivePolicy] = useState(null);
  const [policyHistory, setPolicyHistory] = useState([]);
  const [plans, setPlans] = useState([]);
  const [selectedPlanKey, setSelectedPlanKey] = useState("");
  const [locating, setLocating] = useState(false);
  const [coords, setCoords] = useState(null);
  const [accuracy, setAccuracy] = useState(null);
  const [buying, setBuying] = useState(false);
  const [manualSubmitting, setManualSubmitting] = useState(false);
  const [manualUtr, setManualUtr] = useState("");
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    city: "",
    pincode: "",
    platform: "",
    averageDailyDeliveries: "",
    workHoursPerDay: ""
  });

  const loadData = useCallback(async () => {
    try {
      const [policyRes, historyRes, meRes] = await Promise.all([
        api.get("/policies/active"),
        api.get("/policies/my-policies"),
        api.get("/auth/me")
      ]);
      const policy = policyRes.data?.policy;
      setActivePolicy(policy?._id ? policy : null);
      setPolicyHistory(historyRes.data?.policies || []);

      const meta = policyMeta || {};
      const meUser = meRes.data?.user || user || {};
      const planList = meta.plans || [];
      setPlans(planList);

      const urlPlan = searchParams.get("plan")?.toLowerCase();
      let pendingPlan = null;
      try {
        pendingPlan = sessionStorage.getItem("gigarmour_pending_plan")?.toLowerCase() || null;
        if (pendingPlan) sessionStorage.removeItem("gigarmour_pending_plan");
      } catch {
        pendingPlan = null;
      }
      const validPlanNames = new Set(planList.map((p) => p.name));
      const initialPlan =
        (urlPlan && validPlanNames.has(urlPlan) && urlPlan) ||
        (pendingPlan && validPlanNames.has(pendingPlan) && pendingPlan) ||
        meta.defaultPlan ||
        planList?.[0]?.name ||
        "";

      setSelectedPlanKey((prev) => prev || initialPlan);
      const metaCities = meta.cities || [];
      const savedCityMatch = findCityByName(meUser.city, metaCities);
      const normalizedSavedCity = savedCityMatch ? savedCityMatch.city.name : meUser.city || "";
      setForm((prev) => ({
        city: prev.city || normalizedSavedCity,
        pincode: prev.pincode || meUser.pincode || "",
        platform: prev.platform || meUser.platform || meta.platforms?.[0] || "",
        averageDailyDeliveries:
          prev.averageDailyDeliveries ||
          (meUser.averageDailyDeliveries != null ? String(meUser.averageDailyDeliveries) : ""),
        workHoursPerDay:
          prev.workHoursPerDay ||
          (meUser.workHoursPerDay != null ? String(meUser.workHoursPerDay) : "")
      }));
      if (meUser.location?.lat && meUser.location?.lon) {
        setCoords((prev) => prev || { lat: meUser.location.lat, lon: meUser.location.lon });
      }
    } catch (error) {
      console.error("Policy fetch error:", error);
    } finally {
      setLoading(false);
    }
  }, [policyMeta, searchParams, user]);

  useEffect(() => {
    loadData();
    const refreshVisiblePolicy = () => {
      if (document.visibilityState === "visible") loadData();
    };
    const intervalId = window.setInterval(refreshVisiblePolicy, 15000);
    document.addEventListener("visibilitychange", refreshVisiblePolicy);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", refreshVisiblePolicy);
    };
  }, [loadData]);

  useEffect(() => {
    const urlPlan = searchParams.get("plan")?.toLowerCase();
    if (urlPlan && plans.some((p) => p.name === urlPlan)) {
      setSelectedPlanKey(urlPlan);
    }
  }, [searchParams, plans]);

  const handleDetectLocation = async () => {
    setLocating(true);
    try {
      const loc = await getAccurateLocation();
      setCoords({ lat: loc.latitude, lon: loc.longitude });
      setAccuracy(loc.accuracy ?? null);
      const geo = await reverseGeocode(loc.latitude, loc.longitude).catch(() => ({
        city: "",
        pincode: ""
      }));
      const metaCities = policyMeta?.cities || [];
      const resolved = resolveSupportedCity({
        detectedCity: geo.city,
        lat: loc.latitude,
        lon: loc.longitude,
        cities: metaCities
      });
      const resolvedCityName = resolved.city?.name || geo.city;
      setForm((prev) => ({
        ...prev,
        city: resolvedCityName || prev.city,
        pincode: geo.pincode || prev.pincode
      }));
      const acc = formatAccuracy(loc.accuracy);
      if (metaCities.length > 0 && resolvedCityName && !resolved.city) {
        const issue = formatCityIssue({
          cityName: resolvedCityName,
          lat: loc.latitude,
          lon: loc.longitude,
          cities: metaCities
        });
        toast.error(issue || `"${resolvedCityName}" is not a supported city`);
      } else {
        toast.success(
          resolvedCityName
            ? `Detected ${resolvedCityName}${acc ? ` (${acc})` : ""}`
            : acc
              ? `Location detected (${acc})`
              : "Location detected"
        );
      }
    } catch (err) {
      toast.error(
        err?.message?.includes("denied")
          ? "Allow location access to detect your city"
          : "Unable to detect location"
      );
    } finally {
      setLocating(false);
    }
  };

  const handleBuyWithRazorpay = async () => {
    if (paymentGateway && !paymentGateway.configured) {
      toast.error("Razorpay is not configured on the backend server yet.");
      return;
    }

    if (!selectedPlanKey) {
      toast.error("Select a policy plan before payment");
      return;
    }
    if (!form.platform) {
      toast.error("Select your delivery platform before payment");
      return;
    }
    if (form.averageDailyDeliveries === "") {
      toast.error("Enter your average daily deliveries before payment");
      return;
    }
    if (form.workHoursPerDay === "") {
      toast.error("Enter your daily work hours before payment");
      return;
    }

    const deliveriesNum = Number(form.averageDailyDeliveries);
    const hoursNum = Number(form.workHoursPerDay);
    if (!Number.isFinite(deliveriesNum) || deliveriesNum <= 0) {
      toast.error("Average daily deliveries must be greater than 0");
      return;
    }
    if (!Number.isFinite(hoursNum) || hoursNum <= 0 || hoursNum > 24) {
      toast.error("Work hours per day must be greater than 0 and at most 24");
      return;
    }

    setBuying(true);
    try {
      const metaCities = policyMeta?.cities || [];
      let finalCoords = coords;
      let finalCity = form.city;
      let finalPincode = form.pincode;

      if (!finalCoords || !finalCity || !finalPincode) {
        const loc = await getAccurateLocation();
        finalCoords = { lat: loc.latitude, lon: loc.longitude };
        setCoords(finalCoords);
        setAccuracy(loc.accuracy ?? null);
        const geo = await reverseGeocode(loc.latitude, loc.longitude).catch(() => ({
          city: "",
          pincode: ""
        }));
        finalCity = finalCity || geo.city;
        finalPincode = finalPincode || geo.pincode;
      }

      if (!finalCoords) {
        toast.error("Tap Detect location to capture your GPS coordinates");
        return;
      }

      const resolved = resolveSupportedCity({
        detectedCity: finalCity,
        lat: finalCoords.lat,
        lon: finalCoords.lon,
        cities: metaCities
      });
      if (resolved.city && (!findCityByName(finalCity, metaCities) || resolved.source === "alias")) {
        finalCity = resolved.city.name;
      }

      setForm((prev) => ({
        ...prev,
        city: finalCity,
        pincode: finalPincode
      }));

      if (!finalCity) {
        toast.error("Could not detect your city from GPS. Tap Re-detect location or update your city in Profile.");
        return;
      }
      if (!finalPincode) {
        toast.error("Could not detect your pincode from GPS. Update your pincode in Profile or tap Re-detect location.");
        return;
      }

      const detectedCityIssue = formatCityIssue({
        cityName: finalCity,
        lat: finalCoords.lat,
        lon: finalCoords.lon,
        cities: metaCities
      });
      if (detectedCityIssue) {
        toast.error(detectedCityIssue);
        return;
      }

      const orderRes = await api.post("/policies/create-order", {
        city: finalCity,
        pincode: finalPincode,
        platform: form.platform,
        averageDailyDeliveries: deliveriesNum,
        workHoursPerDay: hoursNum,
        lat: finalCoords.lat,
        lon: finalCoords.lon,
        plan: selectedPlanKey
      });

      const { order, keyId, plan: orderedPlan, premium } = orderRes.data;

      await openRazorpayCheckout({
        keyId,
        order,
        planLabel: orderedPlan?.label || selectedPlanKey,
        user,
        onSuccess: async (paymentResponse) => {
          const verifyRes = await api.post("/policies/verify-payment", {
            ...paymentResponse,
            plan: orderedPlan?.name || selectedPlanKey
          });
          setActivePolicy(verifyRes.data?.policy || null);
          toast.success(
            `Payment verified! ${orderedPlan?.label || ""} cover active (₹${verifyRes.data?.policy?.premium ?? premium}).`
          );
          await loadData();
        },
        onDismiss: () => toast("Payment cancelled"),
        onFailure: (msg) => toast.error(msg)
      });
    } catch (error) {
      toast.error(
        error.response?.data?.message || error.message || "Unable to start Razorpay checkout"
      );
    } finally {
      setBuying(false);
    }
  };

  const selectedPlanObj = plans.find((p) => p.name === selectedPlanKey) || plans[0];
  const cities = useMemo(() => policyMeta?.cities || [], [policyMeta]);
  const platforms = policyMeta?.platforms || [];
  const defaultPlanKey = policyMeta?.defaultPlan || plans?.[0]?.name || "silver";
  const paymentGateway = policyMeta?.paymentGateway || null;
  const selectedCity = findCityByName(form.city, cities)?.city || null;
  const cityIssue = useMemo(
    () =>
      form.city && cities.length > 0
        ? formatCityIssue({
            cityName: form.city,
            lat: coords?.lat,
            lon: coords?.lon,
            cities
          })
        : null,
    [form.city, coords?.lat, coords?.lon, cities]
  );
  const getPlanPrice = (plan) =>
    selectedCity
      ? Math.round(selectedCity.weeklyPremiumInr * (plan?.premiumMultiplier ?? 1))
      : plan?.weeklyPrice ?? null;
  const selectedPremium = getPlanPrice(selectedPlanObj);
  const pendingManualPolicy = policyHistory.find(
    (policy) => policy.paymentMethod === "manual_upi" && policy.status === "pending_verification"
  );

  const handleSubmitManualPayment = async (event) => {
    event.preventDefault();
    const rawUtr = manualUtr.trim();
    if (!rawUtr) {
      toast.error("Enter your UPI transaction reference (UTR)");
      return;
    }
    const cleanUtr = rawUtr.toUpperCase();
    if (!/^[A-Z0-9-]{4,80}$/.test(cleanUtr)) {
      toast.error("Enter a valid UTR / transaction reference (4–80 letters, numbers, or hyphens)");
      return;
    }
    if (!selectedPlanKey) {
      toast.error("Select a policy plan before submitting payment");
      return;
    }
    setManualSubmitting(true);
    try {
      const response = await api.post("/policies/manual-payment", {
        plan: selectedPlanKey,
        utr: cleanUtr
      });
      setManualUtr("");
      toast.success(response.data?.message || "Payment submitted for review");
      await loadData();
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to submit manual payment");
    } finally {
      setManualSubmitting(false);
    }
  };

  const coverageRows = useMemo(() => {
    const details = activePolicy?.coverageDetails || selectedPlanObj?.coverageDetails;
    if (!details) return [];

    return Object.entries(details).map(([key, d]) => ({
      key,
      label: d?.label || formatLabel(key),
      ...(triggerIcons[key] || {
        icon: ShieldCheck,
        accent: "bg-zinc-100 text-zinc-700 dark:bg-white/10 dark:text-zinc-200"
      }),
      threshold: d?.threshold,
      unit: d?.unit,
      payout: d?.payout
    }));
  }, [activePolicy, selectedPlanObj]);

  return (
    <div className={`${isDark ? "precision-shell" : ""} min-h-screen text-zinc-900 dark:text-zinc-100`}>
      <Navbar />
      <main className="mx-auto w-full max-w-5xl space-y-6 px-5 py-10 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#c2410c] dark:text-[#fb923c]">
              Plans
            </p>
            <h1 className="font-display mt-1 text-3xl font-bold text-zinc-950 dark:text-white">
              {activePolicy ? "Active policy" : "Choose plan"}
            </h1>
          </div>
          {paymentGateway && !paymentGateway.configured && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              Payment unavailable
            </span>
          )}
        </div>

        {metaLoading && (
          <p className="text-sm text-zinc-500">Loading supported cities and plan details…</p>
        )}
        {metaError && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            <span>Unable to load supported cities and plan details.</span>
            <button type="button" onClick={retryMeta} className="font-semibold underline">
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="space-y-4">
            <div className="h-48 animate-pulse rounded-2xl bg-zinc-200/70 dark:bg-zinc-800/70" />
            <div className="h-64 animate-pulse rounded-2xl bg-white dark:bg-zinc-900/70" />
          </div>
        ) : (
          <>
            {activePolicy ? (
              <>
                <section className="card-dark p-7">
                  <div className="relative z-10 flex flex-col justify-between gap-6 sm:flex-row sm:items-start">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md border border-orange-400/40 bg-[#ea580c]/15 px-2.5 py-1 text-xs font-semibold text-[#fb923c]">
                          Active Protection
                        </span>
                        <span className="rounded-md bg-white/10 px-2.5 py-1 text-xs font-semibold capitalize text-zinc-200">
                          {activePolicy.plan || "--"} plan
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          {activePolicy.paymentStatus === "paid" ? "Paid" : activePolicy.paymentStatus}
                        </span>
                      </div>
                      <h2 className="font-display mt-4 text-3xl font-bold capitalize text-white">
                        GigArmour {activePolicy.plan || ""} Shield
                      </h2>
                      <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm text-zinc-300">
                        <CalendarDays className="h-4 w-4 text-[#fb923c]" />
                        {formatDate(activePolicy.weekStartDate)} – {formatDate(activePolicy.weekEndDate)}
                      </p>
                      {(activePolicy.razorpayOrderId || activePolicy.razorpayPaymentId) && (
                        <div className="mt-3 space-y-1 font-mono text-[11px] text-zinc-400">
                          {activePolicy.razorpayOrderId && <p>Order ID: {activePolicy.razorpayOrderId}</p>}
                          {activePolicy.razorpayPaymentId && <p>Payment ID: {activePolicy.razorpayPaymentId}</p>}
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl border border-white/10 bg-white/[0.06] px-6 py-4">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                        Premium
                      </p>
                      <p className="font-display tabular-nums mt-1.5 text-3xl font-bold text-white">
                        ₹{activePolicy.premium}
                      </p>
                      <p className="mt-1 text-xs capitalize text-[#fb923c]">
                        {activePolicy.riskTier || "standard"} risk tier
                      </p>
                    </div>
                  </div>
                </section>

                <section className="card-premium overflow-hidden">
                  <div className="border-b border-zinc-100 px-6 py-5 dark:border-zinc-800 sm:px-7">
                    <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                      Covered Triggers &amp; Payouts
                    </h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-zinc-50 text-[11px] font-semibold uppercase tracking-[0.15em] text-zinc-500 dark:bg-[#0b0c0e]">
                        <tr>
                          <th className="px-6 py-3.5 sm:px-7">Trigger</th>
                          <th className="px-6 py-3.5">Threshold</th>
                          <th className="px-6 py-3.5 text-right sm:px-7">Payout</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {coverageRows.map((row) => {
                          const Icon = row.icon;
                          return (
                            <tr key={row.key} className="transition hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                              <td className="px-6 py-4 sm:px-7">
                                <div className="flex items-center gap-3">
                                  <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${row.accent}`}>
                                    <Icon className="h-4 w-4" />
                                  </span>
                                  <span className="font-semibold text-zinc-900 dark:text-white">
                                    {row.label}
                                  </span>
                                </div>
                              </td>
                              <td className="tabular-nums px-6 py-4 text-zinc-600 dark:text-zinc-300">
                                {row.threshold} {row.unit}
                              </td>
                              <td className="tabular-nums px-6 py-4 text-right font-display text-base font-bold text-zinc-950 dark:text-white sm:px-7">
                                ₹{row.payout}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* All Plans Reference */}
                <section className="card-premium p-6 sm:p-7">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-bold text-zinc-950 dark:text-white">
                        Available Weekly Plans
                      </h3>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Switch after {formatDate(activePolicy.weekEndDate)}.
                      </p>
                    </div>
                  </div>
                  <div className="grid gap-3.5 md:grid-cols-3">
                    {plans.map((plan) => {
                      const isCurrent = activePolicy.plan === plan.name;
                      const estPrice = getPlanPrice(plan);
                      return (
                        <div
                          key={plan.name}
                          className={`rounded-xl border p-5 ${
                            isCurrent
                              ? "border-orange-300 bg-orange-50/70 dark:border-orange-500/40 dark:bg-[#ea580c]/10"
                              : "border-zinc-200 bg-zinc-50/60 dark:border-zinc-800 dark:bg-[#0b0c0e]"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-zinc-800 dark:text-zinc-200">
                              {plan.label}
                            </span>
                            {isCurrent && (
                              <span className="rounded-full bg-[#ea580c] px-2 py-0.5 text-[10px] font-bold text-white">
                                Current
                              </span>
                            )}
                          </div>
                          <p className="font-display tabular-nums mt-2 text-2xl font-bold text-zinc-950 dark:text-white">
                            {isCurrent ? `₹${activePolicy.premium}` : estPrice != null ? `₹${estPrice}` : "—"}
                            <span className="ml-1 text-xs font-normal text-zinc-500">/week</span>
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </>
            ) : (
              /* Buy a Weekly Plan section with real Razorpay Checkout */
              <section className="card-premium p-6 sm:p-8 space-y-6">
                <div>
                  <h2 className="text-xl font-bold text-zinc-950 dark:text-white">
                    Choose a plan
                  </h2>
                </div>

                {paymentGateway && !paymentGateway.configured && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      Checkout unavailable · add Razorpay keys on the server.
                    </span>
                  </div>
                )}
                {pendingManualPolicy && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                    UPI reference{" "}
                    <span className="font-mono font-semibold">{pendingManualPolicy.manualUtr}</span>{" "}
                    is awaiting admin verification.
                  </div>
                )}
                {selectedCity && (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {selectedCity.riskTier} city tier · base ₹{selectedCity.weeklyPremiumInr}/week · {selectedCity.name}
                  </p>
                )}

                <div className="grid gap-3.5 md:grid-cols-3">
                  {plans.map((plan) => {
                    const selected = selectedPlanKey === plan.name;
                    const price = getPlanPrice(plan);
                    const isRecommended = plan.name === defaultPlanKey;
                    return (
                      <button
                        key={plan.name}
                        type="button"
                        onClick={() => setSelectedPlanKey(plan.name)}
                        className={`rounded-xl border p-5 text-left transition-all ${
                          selected
                            ? "border-zinc-900 bg-zinc-900 text-white shadow-md dark:border-[#f97316] dark:bg-zinc-900"
                            : "border-zinc-200 bg-white text-zinc-900 hover:border-zinc-400 dark:border-zinc-800 dark:bg-[#0b0c0e] dark:text-zinc-100 dark:hover:border-zinc-600"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider opacity-80">
                            {plan.label}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {isRecommended && !selected && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-[#c2410c] dark:bg-[#ea580c]/20 dark:text-[#fb923c]">
                                <Sparkles className="h-2.5 w-2.5" />
                                Popular
                              </span>
                            )}
                            {selected && (
                              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#ea580c] text-white">
                                <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                              </span>
                            )}
                          </div>
                        </div>
                        <p className="font-display tabular-nums mt-3 text-2xl font-bold">
                          {price != null ? `₹${price}` : "—"}
                          <span className={`ml-1 text-xs font-normal ${selected ? "text-zinc-300" : "text-zinc-500"}`}>
                            /week
                          </span>
                        </p>
                        <p className={`mt-3 text-[11px] font-semibold ${selected ? "text-[#fb923c]" : "text-zinc-500"}`}>
                          {Object.keys(plan.coverageDetails || {}).length} triggers ·{" "}
                          {(plan.payoutMultiplier * 100).toFixed(0)}% payouts
                        </p>
                      </button>
                    );
                  })}
                </div>

                {/* Auto-Detected Location */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3.5 dark:border-zinc-800 dark:bg-[#0b0c0e]">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#ea580c]" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
                        {form.city
                          ? `${form.city}${form.pincode ? ` · ${form.pincode}` : ""}`
                          : "Location needed"}
                      </p>
                      <p className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                        {coords
                          ? `${coords.lat.toFixed(5)}, ${coords.lon.toFixed(5)}${accuracy != null ? ` · ${formatAccuracy(accuracy)}` : ""}`
                          : "GPS"}
                      </p>
                      {cityIssue && (
                        <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                          {cityIssue}
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleDetectLocation}
                    disabled={locating}
                    className="btn-secondary shrink-0 px-3.5 py-2 text-xs"
                  >
                    <LocateFixed className={`h-3.5 w-3.5 text-[#ea580c] ${locating ? "animate-pulse" : ""}`} />
                    {locating ? "Detecting..." : form.city ? "Re-detect location" : "Detect location"}
                  </button>
                </div>

                <div className="grid gap-3.5 md:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                      Delivery Platform
                    </label>
                    <select
                      className="input-premium"
                      value={form.platform}
                      onChange={(e) => setForm((p) => ({ ...p, platform: e.target.value }))}
                    >
                      <option value="">Select platform</option>
                      {platforms.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                      Avg Daily Deliveries
                    </label>
                    <input
                      className="input-premium tabular-nums"
                      type="number"
                      min="1"
                      placeholder="e.g. 12"
                      value={form.averageDailyDeliveries}
                      onChange={(e) => setForm((p) => ({ ...p, averageDailyDeliveries: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                      Hours Per Day
                    </label>
                    <input
                      className="input-premium tabular-nums"
                      type="number"
                      min="1"
                      max="24"
                      placeholder="e.g. 8"
                      value={form.workHoursPerDay}
                      onChange={(e) => setForm((p) => ({ ...p, workHoursPerDay: e.target.value }))}
                    />
                  </div>
                </div>

                {/* Live Trigger Payout Preview */}
                {coverageRows.length > 0 && (
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-[#0b0c0e]">
                    <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-zinc-500">
                      {selectedPlanObj?.label} Trigger Payouts
                    </p>
                    <div className="grid gap-2 text-sm sm:grid-cols-2">
                      {coverageRows.map((row) => (
                        <div key={row.key} className="flex items-center justify-between text-zinc-700 dark:text-zinc-300">
                          <span>
                            {row.label} ({row.threshold} {row.unit})
                          </span>
                          <span className="tabular-nums font-semibold text-zinc-950 dark:text-white">
                            ₹{row.payout}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleBuyWithRazorpay}
                  disabled={
                    buying ||
                    Boolean(pendingManualPolicy) ||
                    (paymentGateway && !paymentGateway.configured)
                  }
                  className="btn-primary w-full py-3.5 text-sm"
                >
                  <CreditCard className="h-4 w-4" />
                  {buying
                    ? "Opening Razorpay Checkout..."
                    : selectedPremium != null
                      ? `Pay ₹${selectedPremium} with Razorpay (${selectedPlanObj?.label || ""})`
                      : `Buy ${selectedPlanObj?.label || "Plan"} with Razorpay`}
                  {!buying && <ArrowRight className="h-4 w-4" />}
                </button>

                {paymentGateway?.manualUpiId ? (
                  <form
                    onSubmit={handleSubmitManualPayment}
                    className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-[#0b0c0e]"
                  >
                    <div className="flex items-start gap-2">
                      <CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <div>
                        <p className="text-sm font-semibold text-zinc-950 dark:text-white">Manual UPI</p>
                        <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                          Pay ₹{selectedPremium ?? "—"} to{" "}
                          <span className="font-mono font-semibold">{paymentGateway.manualUpiId}</span>, then submit your UTR.
                        </p>
                      </div>
                    </div>
                    <input
                      value={manualUtr}
                      onChange={(event) => setManualUtr(event.target.value)}
                      className="input-premium font-mono"
                      placeholder="UPI transaction reference"
                      aria-label="UPI transaction reference"
                      minLength={4}
                      maxLength={80}
                      required
                    />
                    <button
                      type="submit"
                      disabled={manualSubmitting || Boolean(pendingManualPolicy)}
                      className="btn-secondary w-full py-3 text-sm"
                    >
                      {manualSubmitting ? "Submitting reference…" : "Submit UPI reference"}
                    </button>
                  </form>
                ) : (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Manual UPI is unavailable until the pilot UPI ID is configured.
                  </p>
                )}
              </section>
            )}

            {/* Policy & Payment History */}
            {policyHistory.length > 0 && (
              <section className="card-premium overflow-hidden">
                <div className="flex items-center gap-2 border-b border-zinc-100 px-6 py-4 dark:border-zinc-800">
                  <History className="h-4 w-4 text-zinc-500" />
                  <h3 className="text-base font-bold text-zinc-950 dark:text-white">
                    Policy &amp; Payment History
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-zinc-50 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:bg-[#0b0c0e]">
                      <tr>
                        <th className="px-5 py-3">Plan</th>
                        <th className="px-5 py-3">Period</th>
                        <th className="px-5 py-3">Premium</th>
                        <th className="px-5 py-3">Payment Reference</th>
                        <th className="px-5 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {policyHistory.map((p) => (
                        <tr key={p._id}>
                          <td className="px-5 py-3 font-semibold capitalize text-zinc-900 dark:text-white">
                            {p.plan}
                          </td>
                          <td className="px-5 py-3 text-xs text-zinc-600 dark:text-zinc-300">
                            {formatDate(p.weekStartDate)} – {formatDate(p.weekEndDate)}
                          </td>
                          <td className="tabular-nums px-5 py-3 font-semibold text-zinc-950 dark:text-white">
                            ₹{p.premium}
                          </td>
                          <td className="px-5 py-3 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                            {p.manualUtr || p.razorpayPaymentId || "Legacy / Pre-Razorpay"}
                          </td>
                          <td className="px-5 py-3">
                            <span
                              className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold capitalize ${
                                p.isActive
                                  ? "bg-orange-50 text-[#c2410c] dark:bg-[#ea580c]/15 dark:text-[#fb923c]"
                                  : p.status === "pending_verification"
                                    ? "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                                    : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                              }`}
                            >
                              {p.isActive ? "Active" : formatLabel(p.status)}
                            </span>
                            {p.paymentRejectionReason && (
                              <p className="mt-1 text-xs text-rose-600 dark:text-rose-300">
                                  {p.paymentRejectionReason}
                              </p>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
};

export default PolicyPage;
