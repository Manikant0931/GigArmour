import { useEffect, useMemo, useState } from "react";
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
import { formatAccuracy, getAccurateLocation, reverseGeocode } from "../utils/location";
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
  const [searchParams] = useSearchParams();
  const [activePolicy, setActivePolicy] = useState(null);
  const [policyHistory, setPolicyHistory] = useState([]);
  const [plans, setPlans] = useState([]);
  const [platforms, setPlatforms] = useState([]);
  const [defaultPlanKey, setDefaultPlanKey] = useState("silver");
  const [paymentGateway, setPaymentGateway] = useState(null);
  const [selectedPlanKey, setSelectedPlanKey] = useState("");
  const [planQuotes, setPlanQuotes] = useState({});
  const [estimating, setEstimating] = useState(false);
  const [locating, setLocating] = useState(false);
  const [coords, setCoords] = useState(null);
  const [accuracy, setAccuracy] = useState(null);
  const [buying, setBuying] = useState(false);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    city: "",
    pincode: "",
    platform: "",
    averageDailyDeliveries: "",
    workHoursPerDay: ""
  });

  const loadData = async () => {
    try {
      const [policyRes, historyRes, metaRes, meRes] = await Promise.all([
        api.get("/policies/active"),
        api.get("/policies/my-policies"),
        api.get("/policies/meta"),
        api.get("/auth/me")
      ]);
      const policy = policyRes.data?.policy;
      setActivePolicy(policy?._id ? policy : null);
      setPolicyHistory(historyRes.data?.policies || []);

      const meta = metaRes.data || {};
      const meUser = meRes.data?.user || user || {};
      const planList = meta.plans || [];
      setPlans(planList);
      setPlatforms(meta.platforms || []);
      setDefaultPlanKey(meta.defaultPlan || planList?.[0]?.name || "silver");
      setPaymentGateway(meta.paymentGateway || null);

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
      setForm((prev) => ({
        city: prev.city || meUser.city || "",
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
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const urlPlan = searchParams.get("plan")?.toLowerCase();
    if (urlPlan && plans.some((p) => p.name === urlPlan)) {
      setSelectedPlanKey(urlPlan);
    }
  }, [searchParams, plans]);

  useEffect(() => {
    if (!form.city || plans.length === 0) {
      setPlanQuotes({});
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setEstimating(true);
      try {
        const entries = await Promise.all(
          plans.map(async (p) => {
            try {
              const res = await api.post("/policies/estimate-premium", {
                city: form.city,
                plan: p.name
              });
              return [p.name, res.data?.weeklyPremium ?? null];
            } catch {
              return [p.name, null];
            }
          })
        );
        if (!cancelled) {
          setPlanQuotes(Object.fromEntries(entries));
        }
      } finally {
        if (!cancelled) setEstimating(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [form.city, plans]);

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
      setForm((prev) => ({
        ...prev,
        city: geo.city || prev.city,
        pincode: geo.pincode || prev.pincode
      }));
      const acc = formatAccuracy(loc.accuracy);
      toast.success(
        geo.city
          ? `Detected ${geo.city}${acc ? ` (${acc})` : ""}`
          : acc
            ? `Location detected (${acc})`
            : "Location detected"
      );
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

    if (
      !selectedPlanKey ||
      !form.platform ||
      form.averageDailyDeliveries === "" ||
      form.workHoursPerDay === ""
    ) {
      toast.error("Select a plan and complete your rider shift details");
      return;
    }

    if (Number(form.averageDailyDeliveries) <= 0 || Number(form.workHoursPerDay) <= 0) {
      toast.error("Daily deliveries and work hours must be positive numbers");
      return;
    }

    setBuying(true);
    try {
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
        setForm((prev) => ({
          ...prev,
          city: finalCity,
          pincode: finalPincode
        }));
      }

      if (!finalCity || !finalPincode) {
        toast.error("Tap Detect location first so we can verify your city");
        setBuying(false);
        return;
      }

      const orderRes = await api.post("/policies/create-order", {
        city: finalCity,
        pincode: finalPincode,
        platform: form.platform,
        averageDailyDeliveries: Number(form.averageDailyDeliveries),
        workHoursPerDay: Number(form.workHoursPerDay),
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
  const selectedPremium = planQuotes[selectedPlanKey] ?? null;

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
    <div className="min-h-screen text-zinc-900 dark:text-zinc-100">
      <Navbar />
      <main className="mx-auto w-full max-w-5xl space-y-6 px-5 py-10 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#c2410c] dark:text-[#fb923c]">
              Plans &amp; Coverage Pass
            </p>
            <h1 className="font-display mt-1 text-3xl font-bold text-zinc-950 dark:text-white">
              {activePolicy ? "Your Active Policy" : "Buy a Weekly Plan"}
            </h1>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              Weekly coverage powered by live Razorpay checkout and Tomorrow.io triggers.
            </p>
          </div>
          {paymentGateway && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                paymentGateway.configured
                  ? "border-orange-200 bg-orange-50 text-[#c2410c] dark:border-orange-500/30 dark:bg-[#ea580c]/15 dark:text-[#fb923c]"
                  : "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
              }`}
            >
              {paymentGateway.configured ? (
                <>
                  <CreditCard className="h-3.5 w-3.5" />
                  Razorpay {paymentGateway.mode === "live" ? "Live Mode" : "Test Mode"} Ready
                </>
              ) : (
                <>
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Razorpay Not Configured
                </>
              )}
            </span>
          )}
        </div>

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
                        Weekly Premium Paid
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
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      Verified live via Tomorrow.io.
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-zinc-50 text-[11px] font-semibold uppercase tracking-[0.15em] text-zinc-500 dark:bg-[#0b0c0e]">
                        <tr>
                          <th className="px-6 py-3.5 sm:px-7">Trigger</th>
                          <th className="px-6 py-3.5">Threshold</th>
                          <th className="px-6 py-3.5 text-right sm:px-7">Guaranteed Payout</th>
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
                        Next purchase or plan switch unlocks after {formatDate(activePolicy.weekEndDate)}.
                      </p>
                    </div>
                  </div>
                  <div className="grid gap-3.5 md:grid-cols-3">
                    {plans.map((plan) => {
                      const isCurrent = activePolicy.plan === plan.name;
                      const estPrice = planQuotes[plan.name];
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
                                Current Plan
                              </span>
                            )}
                          </div>
                          <p className="font-display tabular-nums mt-2 text-2xl font-bold text-zinc-950 dark:text-white">
                            {isCurrent ? `₹${activePolicy.premium}` : estPrice != null ? `₹${estPrice}` : "—"}
                            <span className="ml-1 text-xs font-normal text-zinc-500">/week</span>
                          </p>
                          <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">{plan.description}</p>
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
                    Choose a Weekly Plan
                  </h2>
                  <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                    Select a tier and complete payment securely via Razorpay. No free/bypass activation is enabled.
                  </p>
                </div>

                {paymentGateway && !paymentGateway.configured && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      Razorpay API keys (`RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`) are missing on the server. Add them to enable checkout.
                    </span>
                  </div>
                )}

                <div className="grid gap-3.5 md:grid-cols-3">
                  {plans.map((plan) => {
                    const selected = selectedPlanKey === plan.name;
                    const price = planQuotes[plan.name];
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
                          {estimating && price == null ? "..." : price != null ? `₹${price}` : "—"}
                          <span className={`ml-1 text-xs font-normal ${selected ? "text-zinc-300" : "text-zinc-500"}`}>
                            /week
                          </span>
                        </p>
                        <p className={`mt-2 text-xs leading-relaxed ${selected ? "text-zinc-200" : "text-zinc-600 dark:text-zinc-400"}`}>
                          {plan.description}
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
                          : "Location not detected yet"}
                      </p>
                      <p className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                        {coords
                          ? `${coords.lat.toFixed(5)}, ${coords.lon.toFixed(5)}${accuracy != null ? ` · ${formatAccuracy(accuracy)}` : ""}`
                          : "Auto-detected via GPS"}
                      </p>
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
                  disabled={buying || (paymentGateway && !paymentGateway.configured)}
                  className="btn-emerald w-full py-3.5 text-sm"
                >
                  <CreditCard className="h-4 w-4" />
                  {buying
                    ? "Opening Razorpay Checkout..."
                    : estimating && selectedPremium == null
                      ? "Calculating live quote..."
                      : selectedPremium != null
                        ? `Pay ₹${selectedPremium} with Razorpay (${selectedPlanObj?.label || ""})`
                        : `Buy ${selectedPlanObj?.label || "Plan"} with Razorpay`}
                  {!buying && <ArrowRight className="h-4 w-4" />}
                </button>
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
                        <th className="px-5 py-3">Razorpay Payment</th>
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
                            {p.razorpayPaymentId || "Legacy / Pre-Razorpay"}
                          </td>
                          <td className="px-5 py-3">
                            <span
                              className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold capitalize ${
                                p.isActive
                                  ? "bg-orange-50 text-[#c2410c] dark:bg-[#ea580c]/15 dark:text-[#fb923c]"
                                  : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                              }`}
                            >
                              {p.isActive ? "active" : p.status}
                            </span>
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
