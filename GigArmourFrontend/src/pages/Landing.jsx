import { useEffect, useState } from "react";
import { motion as Motion } from "framer-motion";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  CloudRain,
  Droplets,
  Eye,
  Lock,
  Shield,
  ShieldCheck,
  Sparkles,
  Thermometer,
  Wallet,
  Wind,
  Zap
} from "lucide-react";

import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import BrandLogo from "../components/BrandLogo";
import Navbar from "../components/Navbar";
import PremiumDisplay from "../components/PremiumDisplay";
import RiskBadge from "../components/RiskBadge";
import usePolicyMeta from "../hooks/usePolicyMeta";

const triggerIcons = {
  heavy_rain: { icon: CloudRain, accent: "bg-zinc-100 text-zinc-800 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-700" },
  extreme_heat: { icon: Thermometer, accent: "bg-zinc-100 text-zinc-800 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-700" },
  flood_risk: { icon: Droplets, accent: "bg-zinc-100 text-zinc-800 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-700" },
  low_visibility: { icon: Eye, accent: "bg-zinc-100 text-zinc-700 ring-zinc-200 dark:bg-white/10 dark:text-zinc-200 dark:ring-white/15" },
  aqi_spike: { icon: Wind, accent: "bg-zinc-100 text-zinc-800 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-700" }
};

const planCardStyles = {
  bronze: {
    card: "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#131519]",
    badge: "bg-zinc-100 text-zinc-800 dark:bg-zinc-500/20 dark:text-zinc-200"
  },
  silver: {
    card: "border-zinc-900 bg-[#14161a] text-white shadow-sm dark:border-[#f97316]/60",
    badge: "bg-[#ea580c]/20 text-[#fb923c] ring-1 ring-orange-200",
    featured: true
  },
  diamond: {
    card: "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#131519]",
    badge: "bg-zinc-100 text-zinc-800 dark:bg-zinc-500/20 dark:text-zinc-200"
  }
};

const operatorSymbol = (operator) => (operator === "lt" ? "<" : ">");
const numericValue = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const LiveCityTicker = ({ cities = [] }) => (
  <div className="mt-10 overflow-hidden rounded-xl border border-zinc-200 bg-white py-2.5 text-xs text-zinc-600 shadow-sm dark:border-white/10 dark:bg-[#111114] dark:text-zinc-300 dark:shadow-none">
    <Motion.div
      className="flex min-w-max items-center gap-8 px-4"
      animate={{ x: [0, -780] }}
      transition={{ duration: 32, repeat: Infinity, ease: "linear" }}
    >
      {[...cities, ...cities].map((city, index) => (
        <span key={`${city.name}-${index}`} className="inline-flex items-center gap-2 whitespace-nowrap">
          <span className={`h-1.5 w-1.5 rounded-full ${city.riskTier === "high" ? "bg-rose-500" : city.riskTier === "medium" ? "bg-amber-500" : "bg-emerald-500"}`} />
          <strong className="font-mono font-semibold text-zinc-950 dark:text-white">{city.name}</strong>
          <span className="text-zinc-500">{city.riskTier} risk</span>
          <span className="text-zinc-300 dark:text-zinc-600">|</span>
          <span className="font-mono text-zinc-600 dark:text-zinc-400">₹{city.weeklyPremiumInr}/wk</span>
        </span>
      ))}
    </Motion.div>
  </div>
);

const PayoutCalculator = ({ triggers, cities = [], defaultCity }) => {
  const [cityName, setCityName] = useState(defaultCity || "");
  const [weatherResult, setWeatherResult] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [rain, setRain] = useState(null);
  const [heat, setHeat] = useState(null);
  const [aqi, setAqi] = useState(null);
  const selectedCityName = cities.some((item) => item.name === cityName)
    ? cityName
    : defaultCity;
  const city = cities.find((item) => item.name === selectedCityName) || cities[0];
  const rainTrigger = triggers?.heavy_rain;
  const heatTrigger = triggers?.extreme_heat;
  const aqiTrigger = triggers?.aqi_spike;
  const rainThreshold = numericValue(rainTrigger?.threshold);
  const heatThreshold = numericValue(heatTrigger?.threshold);
  const aqiThreshold = numericValue(aqiTrigger?.threshold);
  const requestKey = city?.name ? `${city.name}:${refreshKey}` : "";
  const currentWeatherResult =
    weatherResult?.requestKey === requestKey ? weatherResult : null;
  const weather = currentWeatherResult?.snapshot || null;
  const weatherError = currentWeatherResult?.error || "";
  const weatherLoading = Boolean(city?.name && !currentWeatherResult);

  useEffect(() => {
    if (!city?.name) return undefined;

    let active = true;
    api
      .get(`/weather/current/${encodeURIComponent(city.name)}`)
      .then((response) => {
        const snapshot = response.data?.snapshot;
        if (!snapshot) throw new Error("Weather API returned no snapshot");
        if (!active) return;
        setWeatherResult({ requestKey, snapshot, error: "" });
        setRain(numericValue(snapshot.precipitationIntensity ?? (snapshot.rainIntensity || 0) * 3));
        setHeat(numericValue(snapshot.temperature));
        setAqi(numericValue(snapshot.finalAQI ?? snapshot.aqiEPA ?? snapshot.aqi));
      })
      .catch((error) => {
        if (!active) return;
        setWeatherResult({
          requestKey,
          snapshot: null,
          error:
            error.response?.data?.message ||
            "Live weather is unavailable. Check the weather API configuration."
        });
      });

    return () => {
      active = false;
    };
  }, [city?.name, refreshKey, requestKey]);

  const rainPayout = weather && rain > rainThreshold ? numericValue(rainTrigger?.payout) : 0;
  const heatPayout = weather && heat > heatThreshold ? numericValue(heatTrigger?.payout) : 0;
  const aqiPayout = weather && aqi > aqiThreshold ? numericValue(aqiTrigger?.payout) : 0;
  const triggered = [
    rainPayout > 0 && rainTrigger?.label,
    heatPayout > 0 && heatTrigger?.label,
    aqiPayout > 0 && aqiTrigger?.label
  ].filter(Boolean);
  const payout = Math.max(rainPayout, heatPayout, aqiPayout);
  const triggerSummary =
    weatherLoading
      ? "Loading current weather"
      : weatherError
        ? weatherError
        : !weather
          ? "Waiting for live weather"
        : triggered.length === 0
      ? "No threshold breached"
      : triggered.length === 1
        ? `${city?.name || "Your city"}: ${triggered[0]} threshold breached`
        : `${city?.name || "Your city"}: ${triggered.join(" & ")} breached · highest payout applies`;

  return (
    <section id="payout-calculator" className="card-premium dark:precision-card dark:dark-panel-noise mt-20 scroll-mt-24 rounded-[28px] p-6 sm:p-8">
      <div className="grid gap-8 lg:grid-cols-[0.75fr_1.25fr]">
        <div className="flex flex-col justify-between gap-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#c2410c] dark:text-orange-400">Live payout calculator</p>
            <h2 className="mt-2 text-3xl font-bold text-zinc-950 dark:text-white">Payout preview</h2>
            <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              {weather
                ? `Current weather source: ${weather.source || weather.provider || "API"}`
                : weatherLoading
                  ? "Fetching current weather…"
                  : "Waiting for current weather API"}
            </p>
            <label htmlFor="calc-city" className="mt-6 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
              City
            </label>
            <select
              id="calc-city"
              value={city?.name || ""}
              onChange={(event) => setCityName(event.target.value)}
              disabled={cities.length === 0}
              className="mt-2 w-full rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm leading-snug text-zinc-900 outline-none ring-[#ea580c] focus:ring-2 dark:border-white/10 dark:bg-[#18181b] dark:text-white dark:ring-orange-500"
            >
              {cities.map((item) => (
                <option key={item.name} value={item.name}>{item.name} · {item.riskTier} · ₹{item.weeklyPremiumInr}/week</option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-white/10 dark:bg-[#09090b]/80">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                {city ? `Weekly tier (${city.riskTier} risk)` : "Loading city details"}
              </p>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                {city ? `${city.name} Silver baseline` : "City coverage details are loading"}
              </p>
            </div>
            <p className="font-mono text-xl font-bold text-zinc-950 dark:text-white">
              {city ? `₹${city.weeklyPremiumInr}` : "—"}
            </p>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            { label:rainTrigger?.label || "Rain", value:rain, unit:rainTrigger?.unit || "mm", threshold:rainThreshold, operator:rainTrigger?.operator, breached:rainPayout > 0, set:setRain },
            { label:heatTrigger?.label || "Heat", value:heat, unit:heatTrigger?.unit || "°C", threshold:heatThreshold, operator:heatTrigger?.operator, breached:heatPayout > 0, set:setHeat },
            { label:aqiTrigger?.label || "AQI", value:aqi, unit:aqiTrigger?.unit || "AQI", threshold:aqiThreshold, operator:aqiTrigger?.operator, breached:aqiPayout > 0, set:setAqi }
          ].map((slider) => (
            <div
              key={slider.label}
              className={`rounded-2xl border p-4 transition-colors ${
                slider.breached
                  ? "border-emerald-500/40 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-500/[0.06]"
                  : "border-zinc-200 bg-zinc-50/80 dark:border-white/8 dark:bg-[#18181b]/90"
              }`}
            >
              <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                <span className="font-medium">{slider.label}</span>
                <span className="font-mono font-bold text-zinc-950 dark:text-white">
                  {weather ? `${slider.value} ${slider.unit}` : `— ${slider.unit}`}
                </span>
              </div>
              <input
                aria-label={`${slider.label} intensity`}
                type="range"
                min="0"
                max={Math.ceil(Math.max(1, slider.threshold * 1.5, (numericValue(slider.value) || 0) * 1.2))}
                value={slider.value ?? 0}
                disabled={!weather || weatherLoading}
                onChange={(event) => slider.set(Number(event.target.value))}
                className="mt-5 w-full accent-[#ea580c] dark:accent-[#f97316]"
              />
              <div className="mt-4 flex items-center justify-between text-[11px]">
                <span className="text-zinc-500">
                  Threshold {operatorSymbol(slider.operator)} {Number.isFinite(slider.threshold) ? slider.threshold : "—"} {slider.unit}
                </span>
                <span className={`font-semibold ${slider.breached ? "text-emerald-600 dark:text-emerald-400" : "text-zinc-400"}`}>
                  {!weather ? "Unavailable" : slider.breached ? "Triggered" : "Normal"}
                </span>
              </div>
            </div>
          ))}
          <div className="sm:col-span-3 flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-50 p-5 dark:border-emerald-500/25 dark:bg-emerald-950/40 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Estimated payout preview</p>
              <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">{triggerSummary}</p>
              {weatherError && (
                <button
                  type="button"
                  onClick={() => setRefreshKey((key) => key + 1)}
                  className="mt-2 text-xs font-semibold text-[#c2410c] underline dark:text-orange-300"
                >
                  Retry live weather
                </button>
              )}
            </div>
            <p className="font-mono text-4xl font-bold text-emerald-600 dark:text-emerald-400">
              {weather ? `₹${payout}` : "—"}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};

const FraudDefenseCards = ({ layers = [] }) => {
  if (!layers.length) return null;

  return (
    <section id="fraud-defenses" className="mt-20 scroll-mt-24">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#c2410c] dark:text-orange-400">Explainable risk engine</p>
      <h2 className="mt-2 text-3xl font-bold text-zinc-950 dark:text-white">Fraud defenses</h2>
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {layers.map((layer, index) => (
          <Motion.article
            key={layer.key}
            initial={{ opacity:0, y:10 }}
            whileInView={{ opacity:1, y:0 }}
            viewport={{ once:true, amount:0.15 }}
            transition={{ duration:0.25, delay:index*0.03 }}
            className="card-premium flex min-h-44 flex-col justify-between p-5"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs text-zinc-500">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#c2410c] dark:border-orange-500/20 dark:bg-orange-500/10 dark:text-orange-300">
                {layer.cap} pts
              </span>
            </div>
            <div className="mt-6">
              <h3 className="text-lg font-bold text-zinc-950 dark:text-white">{layer.label}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                {layer.description}
              </p>
            </div>
          </Motion.article>
        ))}
      </div>
    </section>
  );
};

const Landing = () => {
  const { isSignedIn, isAdmin } = useAuth();
  const { isDark } = useTheme();
  const { meta, loading: metaLoading, error: metaError, retry: retryMeta } = usePolicyMeta();
  const [previewEstimate, setPreviewEstimate] = useState(null);
  const [estimateLoading, setEstimateLoading] = useState(true);
  const [estimateError, setEstimateError] = useState("");
  const [estimateRetry, setEstimateRetry] = useState(0);

  useEffect(() => {
    let active = true;
    const loadEstimate = async () => {
      if (!meta?.defaultCity || !meta?.defaultPlan) {
        setEstimateLoading(metaLoading);
        if (!metaLoading) setEstimateError("Live plan details are unavailable.");
        return;
      }
      setEstimateLoading(true);
      setEstimateError("");
      try {
        const estRes = await api.post("/policies/estimate-premium", {
          city: meta.defaultCity,
          plan: meta.defaultPlan
        });
        if (active) setPreviewEstimate(estRes.data);
      } catch (err) {
        console.error("[Landing] Failed to fetch premium preview:", err.message);
        if (active) {
          setPreviewEstimate(null);
          setEstimateError(err.response?.data?.message || "Live pricing API is unavailable.");
        }
      } finally {
        if (active) setEstimateLoading(false);
      }
    };
    loadEstimate();
    return () => {
      active = false;
    };
  }, [meta, metaLoading, estimateRetry]);

  const loading = metaLoading;
  const plans = meta?.plans || [];
  const platforms = meta?.platforms || [];
  const cities = meta?.cities || [];
  const triggerEntries = Object.entries(meta?.triggers || {});
  const citiesCount = meta?.cities?.length || 0;
  const defaultCity = meta?.cities?.find((city) => city.name === meta?.defaultCity);
  const getPlanPrice = (plan) =>
    defaultCity
      ? Math.round(defaultCity.weeklyPremiumInr * (plan?.premiumMultiplier ?? 1))
      : plan?.weeklyPrice;

  return (
    <div className={`${isDark ? "precision-shell" : ""} min-h-screen text-zinc-900 dark:text-zinc-100`}>
      <Navbar />

      <main className="mx-auto w-full max-w-7xl px-5 pb-20 pt-10 sm:px-6 lg:pt-16">
        {metaError && (
          <div className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            <span>Unable to load current city and plan details.</span>
            <button type="button" onClick={retryMeta} className="font-semibold underline">
              Retry
            </button>
          </div>
        )}
        {/* Hero */}
        <section className="hero-shell grid items-center gap-10 px-1 py-2 lg:grid-cols-[1.15fr_0.85fr] lg:gap-14 lg:px-2 lg:py-8">
          <div className="relative z-10">
            <div className="inline-flex items-center gap-2 rounded-full border border-zinc-300/90 bg-white/90 px-3 py-1.5 text-xs font-semibold text-zinc-700 shadow-sm backdrop-blur dark:border-zinc-700 dark:bg-zinc-900/90 dark:text-zinc-200">
              <span className="h-1.5 w-1.5 rounded-full bg-[#22c55e] shadow-[0_0_0_4px_rgba(34,197,94,0.12)]" />
              Live coverage
              <span className="text-zinc-300 dark:text-zinc-700">·</span>
              <span className="text-zinc-500 dark:text-zinc-400">Verified payouts</span>
            </div>

            <h1 className="mt-6 max-w-3xl text-4xl font-bold leading-[1.05] tracking-[-0.045em] text-zinc-950 dark:text-white sm:text-5xl lg:text-[64px]">
              <span className="dark-accent-text">Weather-proof</span> income.
            </h1>

            <p className="mt-5 max-w-xl text-base leading-7 text-zinc-600 dark:text-zinc-300 sm:text-lg">
              Weekly weather cover for delivery riders.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              {isSignedIn ? (
                isAdmin ? (
                  <Link to="/admin" className="btn-primary px-6 py-3 text-sm">
                    Open console
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <>
                    <Link to="/dashboard" className="btn-primary px-6 py-3 text-sm">
                      Dashboard
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                    <Link to="/policy" className="btn-secondary px-5 py-3 text-sm">
                      Plans
                    </Link>
                  </>
                )
              ) : (
                <Link to="/register" className="btn-primary px-6 py-3.5 text-sm">
                  Get started
                  <ArrowRight className="h-4 w-4" />
                </Link>
              )}
            </div>

            <div className="mt-9 grid grid-cols-3 gap-4 border-t border-zinc-200/80 pt-7 dark:border-white/10 sm:max-w-lg">
              <div>
                <p className="font-display tabular-nums text-2xl font-bold text-zinc-950 dark:text-white">
                  {metaLoading || metaError ? "—" : triggerEntries.length}
                </p>
                <p className="mt-0.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Triggers
                </p>
              </div>
              <div>
                <p className="font-display tabular-nums text-2xl font-bold text-zinc-950 dark:text-white">
                  {metaLoading || metaError ? "—" : citiesCount}
                </p>
                <p className="mt-0.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Cities
                </p>
              </div>
              <div>
                <p className="font-display tabular-nums text-2xl font-bold text-zinc-950 dark:text-white">
                  {metaLoading || metaError ? "—" : plans.length}
                </p>
                <p className="mt-0.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Plans
                </p>
              </div>
            </div>
          </div>

          {/* Live Preview Card */}
          <div className="card-dark p-6 sm:p-7">
            <div className="relative z-10 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#ea580c]/20 text-[#fb923c]">
                    <ShieldCheck className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold text-white">Live quote</p>
                    <p className="text-[11px] text-zinc-300">
                      {previewEstimate?.city || meta?.defaultCity || "Loading..."} ·{" "}
                      {previewEstimate?.plan
                        ? `${previewEstimate.plan} plan`
                        : "Live API estimate"}
                    </p>
                  </div>
                </div>
                <span className="rounded-md border border-orange-200 bg-[#ea580c]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#fb923c]">
                  {estimateLoading ? "Loading" : previewEstimate ? "Live" : "Unavailable"}
                </span>
              </div>

              {estimateLoading ? (
                <div className="space-y-4">
                  <div className="h-28 animate-pulse rounded-2xl bg-white/10" />
                  <div className="h-28 animate-pulse rounded-2xl bg-white/10" />
                </div>
              ) : estimateError ? (
                <div className="rounded-xl border border-rose-300/30 bg-rose-500/10 p-4 text-sm text-rose-200">
                  <p>{estimateError}</p>
                  <button
                    type="button"
                    onClick={() => setEstimateRetry((retry) => retry + 1)}
                    className="mt-2 font-semibold underline"
                  >
                    Retry live pricing
                  </button>
                </div>
              ) : previewEstimate ? (
                <>
                  <RiskBadge
                    tier={previewEstimate.riskTier}
                    score={previewEstimate.riskScore}
                  />
                  <PremiumDisplay
                    amount={previewEstimate.weeklyPremium}
                    tier={previewEstimate.riskTier}
                  />
                </>
              ) : (
                <p className="text-sm text-zinc-300">Live pricing is unavailable.</p>
              )}

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Platforms
                  </p>
                  <p className="mt-1 text-xs leading-snug font-medium text-white">
                    {metaLoading ? "Loading..." : platforms.length > 0 ? platforms.join(", ") : "—"}
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Pricing
                  </p>
                  <p className="mt-1 text-xs font-medium text-white">
                    Dynamic weekly risk
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {cities.length > 0 && <LiveCityTicker cities={cities} />}

        {/* Trust strip */}
        <section className="mt-16 grid gap-4 sm:grid-cols-3">
          {[
            {
              icon: Zap,
              title: "Auto triggers",
              desc: "Verified weather, automatic claims."
            },
            {
              icon: Lock,
              title: "Fraud checks",
              desc: "Four layers protect payouts."
            },
            {
              icon: Wallet,
              title: "Weekly cover",
              desc: "Clear prices, fixed payouts."
            }
          ].map(({ icon: Icon, title, desc }) => (
            <div key={title} className="card-premium flex items-start gap-4 p-5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-950 text-[#fb923c] dark:bg-[#ea580c]/15 dark:text-[#fb923c]">
                <Icon className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">{title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {desc}
                </p>
              </div>
            </div>
          ))}
        </section>

        {/* How it works */}
        <section id="how-it-works" className="mt-20 scroll-mt-24">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#c2410c] dark:text-[#fb923c]">
              How it works
            </p>
            <h2 className="font-display mt-2 text-3xl font-bold text-zinc-950 dark:text-white sm:text-4xl">
              Three steps
            </h2>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {[
              {
                step: "01",
                title: "Pick a plan",
                desc: "Choose your city and plan."
              },
              {
                step: "02",
                title: "Live monitoring",
                desc: "Local weather is monitored."
              },
              {
                step: "03",
                title: "Get paid",
                desc: "Approved claims are paid to UPI or bank."
              }
            ].map((item) => (
              <div
                key={item.step}
                className="card-premium p-6 transition hover:-translate-y-0.5 hover:shadow-lg"
              >
                <span className="font-display inline-flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50 text-sm font-bold text-[#c2410c] ring-1 ring-orange-200 dark:bg-[#ea580c]/15 dark:text-[#fb923c] dark:ring-orange-200">
                  {item.step}
                </span>
                <h3 className="font-display mt-5 text-lg font-bold text-zinc-950 dark:text-white">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        <PayoutCalculator
          triggers={meta?.triggers}
          cities={cities}
          defaultCity={meta?.defaultCity}
        />

        {/* Live Triggers Grid */}
        <section id="live-triggers" className="mt-20 scroll-mt-24">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#c2410c] dark:text-[#fb923c]">
                Parametric Coverage
              </p>
              <h2 className="font-display mt-2 text-3xl font-bold text-zinc-950 dark:text-white sm:text-4xl">
                Live triggers
              </h2>
            </div>
            <Link
              to={isSignedIn ? (isAdmin ? "/admin" : "/policy") : "/register"}
              className="text-sm font-semibold text-[#c2410c] hover:text-[#9a3412] dark:text-[#fb923c] dark:hover:text-[#fdba74]"
            >
              {isSignedIn ? (isAdmin ? "Open console →" : "View plans →") : "Explore plans →"}
            </Link>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {loading
              ? Array.from({ length: 5 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-44 animate-pulse rounded-3xl bg-white/80 dark:bg-zinc-900/60"
                  />
                ))
              : triggerEntries.map(([key, trigger]) => {
                  const style = triggerIcons[key] || triggerIcons.heavy_rain;
                  const Icon = style.icon;
                  return (
                    <div
                      key={key}
                      className="card-premium flex flex-col p-5 transition duration-200 hover:-translate-y-0.5 hover:border-zinc-300 dark:hover:border-white/20"
                    >
                      <span
                        className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ring-1 ${style.accent}`}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <h3 className="font-display mt-4 text-base font-bold text-zinc-950 dark:text-white">
                        {trigger.label}
                      </h3>
                      <p className="tabular-nums mt-1 text-xs font-semibold text-[#c2410c] dark:text-[#fb923c]">
                        {operatorSymbol(trigger.operator)} {trigger.threshold} {trigger.unit}
                      </p>
                      <p className="tabular-nums mt-auto pt-3 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                        Baseline payout: <strong className="text-zinc-900 dark:text-white">₹{trigger.payout}</strong>
                      </p>
                    </div>
                  );
                })}
          </div>
        </section>

        <FraudDefenseCards layers={meta?.fraudLayers} />

        {/* Live Plans Preview */}
        <section className="mt-20">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#c2410c] dark:text-[#fb923c]">
              Weekly Plans
            </p>
            <h2 className="font-display mt-2 text-3xl font-bold text-zinc-950 dark:text-white sm:text-4xl">
              Weekly cover
            </h2>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {loading
              ? Array.from({ length: 3 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-56 animate-pulse rounded-3xl bg-white/80 dark:bg-zinc-900/60"
                  />
                ))
              : plans.map((plan) => {
                  const style = planCardStyles[plan.name] || planCardStyles.silver;
                  const triggerCount = Object.keys(plan.coverageDetails || {}).length;
                  return (
                    <div
                      key={plan.name}
                      className={`relative rounded-3xl border p-7 transition duration-200 hover:-translate-y-0.5 ${style.card}`}
                    >
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${style.badge}`}
                      >
                        {style.featured && <Sparkles className="h-3 w-3" />}
                        {(plan.payoutMultiplier * 100).toFixed(0)}% payout scale
                      </span>
                      <h3
                        className={`font-display mt-5 text-2xl font-bold ${
                          style.featured ? "text-white" : "text-zinc-950 dark:text-white"
                        }`}
                      >
                        {plan.label}
                      </h3>
                      {getPlanPrice(plan) != null && (
                        <p
                          className={`font-display tabular-nums mt-2 text-3xl font-bold ${
                            style.featured ? "text-white" : "text-zinc-950 dark:text-white"
                          }`}
                        >
                          ₹{getPlanPrice(plan)}
                          <span
                            className={`ml-1 text-xs font-normal ${
                              style.featured ? "text-zinc-300" : "text-zinc-500 dark:text-zinc-400"
                            }`}
                          >
                            /week
                          </span>
                        </p>
                      )}
                      <ul
                        className={`mt-5 space-y-2.5 text-xs font-medium ${
                          style.featured ? "text-zinc-200" : "text-zinc-700 dark:text-zinc-300"
                        }`}
                      >
                        <li className="flex items-center gap-2">
                          <CheckCircle2
                            className={`h-4 w-4 shrink-0 ${
                              style.featured ? "text-[#fb923c]" : "text-[#c2410c] dark:text-[#fb923c]"
                            }`}
                          />
                          {triggerCount} active triggers
                        </li>
                        <li className="flex items-center gap-2">
                          <CheckCircle2
                            className={`h-4 w-4 shrink-0 ${
                              style.featured ? "text-[#fb923c]" : "text-[#c2410c] dark:text-[#fb923c]"
                            }`}
                          />
                          {(plan.premiumMultiplier * 100).toFixed(0)}% weekly premium factor
                        </li>
                        <li className="flex items-center gap-2">
                          <CheckCircle2
                            className={`h-4 w-4 shrink-0 ${
                              style.featured ? "text-[#fb923c]" : "text-[#c2410c] dark:text-[#fb923c]"
                            }`}
                          />
                          UPI or bank payout
                        </li>
                      </ul>
                      {isAdmin ? (
                        <Link
                          to="/admin"
                          className={`mt-6 inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-xs font-semibold transition ${
                            style.featured
                              ? "bg-[#ea580c] text-white hover:bg-[#c2410c]"
                              : "bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                          }`}
                        >
                          Manage plan
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      ) : (
                        <Link
                          to={isSignedIn ? `/policy?plan=${plan.name}` : "/register"}
                          onClick={() => {
                            if (!isSignedIn) {
                              try {
                                sessionStorage.setItem("gigarmour_pending_plan", plan.name);
                              } catch {
                                // ignore storage errors
                              }
                            }
                          }}
                          className={`mt-6 inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-xs font-semibold transition ${
                            style.featured
                              ? "bg-[#ea580c] text-white hover:bg-[#c2410c]"
                              : "bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                          }`}
                        >
                          {isSignedIn ? `Buy ${plan.label}` : `Choose ${plan.label}`}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      )}
                    </div>
                  );
                })}
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="card-dark mt-20 p-8 sm:p-10">
          <div className="relative z-10 flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
            <div className="max-w-xl">
              <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">
                Cover next week.
              </h2>
              <p className="mt-2 text-sm text-zinc-300">
                {platforms.length > 0 ? platforms.join(", ") : "All major platforms"} · {citiesCount > 0 ? `${citiesCount} cities` : "India"}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              {isSignedIn ? (
                isAdmin ? (
                  <Link to="/admin" className="btn-primary px-6 py-3 text-sm">
                    Open console
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <>
                    <Link to="/policy" className="btn-primary px-6 py-3 text-sm">
                      Buy a plan
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                    <Link
                      to="/dashboard"
                      className="inline-flex items-center justify-center rounded-lg border border-zinc-600 bg-zinc-800/80 px-5 py-3 text-sm font-semibold text-white transition hover:border-zinc-400 hover:bg-zinc-700"
                    >
                      Go to dashboard
                    </Link>
                  </>
                )
              ) : (
                <Link to="/register" className="btn-primary px-6 py-3 text-sm">
                  Get started
                  <ArrowRight className="h-4 w-4" />
                </Link>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-200/80 bg-white/70 dark:border-white/10 dark:bg-[#0b0c0e]/70">
        <div className="mx-auto flex w-full max-w-7xl flex-col items-center justify-between gap-3 px-5 py-6 text-xs text-zinc-500 dark:text-zinc-400 sm:flex-row sm:px-6">
          <BrandLogo size="h-6 w-6" textClass="text-sm text-zinc-800 dark:text-zinc-200" />
          <p>© {new Date().getFullYear()} GigArmour · Built by Manikant</p>
        </div>
      </footer>
    </div>
  );
};

export default Landing;
