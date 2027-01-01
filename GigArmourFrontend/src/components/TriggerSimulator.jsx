import { useCallback, useEffect, useState } from "react";
import { motion as Motion } from "framer-motion";
import toast from "react-hot-toast";
import { Play, Cloud, Thermometer, Droplets, Eye, CloudDrizzle } from "lucide-react";

import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import usePolicyMeta from "../hooks/usePolicyMeta";

const triggerIconMap = {
  heavy_rain: CloudDrizzle,
  extreme_heat: Thermometer,
  flood_risk: Droplets,
  low_visibility: Eye,
  aqi_spike: Cloud
};

const TriggerSimulator = () => {
  const { user } = useAuth();
  const { meta, loading: metaLoading, error: metaError, retry: retryMeta } = usePolicyMeta();
  const isVisible = user?.role === "admin" || import.meta.env.DEV;
  const [city, setCity] = useState("");
  const [activeCityNames, setActiveCityNames] = useState([]);
  const [conditionOptions, setConditionOptions] = useState([]);
  const [condition, setCondition] = useState(null);
  const [value, setValue] = useState("");
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [activeCitiesLoading, setActiveCitiesLoading] = useState(true);
  const [activeCitiesError, setActiveCitiesError] = useState(null);

  const loadActiveCities = useCallback(async () => {
    if (!isVisible) return;
    setActiveCitiesLoading(true);
    setActiveCitiesError(null);
    try {
      const response = await api.get("/weather/active-cities");
      setActiveCityNames(
        (response.data?.cities || [])
          .filter((item) => item.isActive === true)
          .map((item) => item.name)
      );
    } catch (error) {
      console.error("[TriggerSimulator] Error loading active cities:", error);
      setActiveCitiesError(error);
    } finally {
      setActiveCitiesLoading(false);
    }
  }, [isVisible]);

  useEffect(() => {
    loadActiveCities();
  }, [loadActiveCities]);

  useEffect(() => {
    const options = Object.entries(meta?.triggers || {}).map(([key, trigger]) => ({
      key,
      label: trigger.label || key,
      icon: triggerIconMap[key] || Cloud,
      threshold: trigger.threshold ?? 0,
      operator: trigger.operator || "gt",
      unit: trigger.unit || ""
    }));
    setConditionOptions(options);
    setCondition(options[0] || null);
  }, [meta]);

  const cities = (meta?.cities || []).filter((item) => activeCityNames.includes(item.name));
  const citiesLoading = metaLoading || activeCitiesLoading;

  useEffect(() => {
    if (cities.length > 0 && !cities.some((item) => item.name === city)) {
      setCity(cities[0].name);
    } else if (cities.length === 0 && city) {
      setCity("");
    }
  }, [cities, city]);

  useEffect(() => {
    if (!condition) return;
    setValue(
      String(
        condition.operator === "lt"
          ? Math.max(0, condition.threshold - 10)
          : condition.threshold + 10
      )
    );
  }, [condition]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!city || !condition) {
      return;
    }

    setLoading(true);
    try {
      const response = await api.post("/weather/simulate", {
        city,
        condition: condition.key,
        value: Number(value)
      });

      const data = response.data;
      const claimsCreated = data.results?.claimsCreated || 0;
      setSummary({
        city,
        condition,
        claimsCreated,
        claimStatuses: data.results?.claimStatuses || {},
        claimedUsers: data.results?.claimedUsers || [],
        warning: data.diagnostics?.warning || null
      });
      if (claimsCreated > 0) {
        toast.success(`Simulation created ${claimsCreated} claim(s)`);
      } else {
        toast(data.diagnostics?.warning || "No new claims triggered");
      }
    } catch (error) {
      console.error("[TriggerSimulator] Simulation error:", error);
      toast.error(error.response?.data?.message || "Simulation failed");
    } finally {
      setLoading(false);
    }
  };

  if (!isVisible) {
    return null;
  }

  return (
    <div className="card-premium p-6 sm:p-7">
      <div className="mb-5 flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-950 text-[#fb923c] dark:bg-[#ea580c]/20">
          <Play className="h-5 w-5" />
        </span>
        <div>
          <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
            Simulator
          </h3>
        </div>
      </div>

      <form className="space-y-5" onSubmit={handleSubmit}>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              City
            </label>
            <select
              className="input-premium"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              disabled={citiesLoading || cities.length === 0}
            >
              <option value="">
                {citiesLoading
                  ? "Loading cities..."
                  : cities.length === 0
                    ? "No active policies found"
                    : "Select a city"}
              </option>
              {cities.map((option) => (
                <option key={option.name} value={option.name}>
                  {option.name} ({option.activePolicies || 0} {(option.activePolicies || 0) === 1 ? "policy" : "policies"})
                </option>
              ))}
            </select>
            {cities.length === 0 && !citiesLoading && (
              <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                No active policies yet. Approve a policy in the Policies tab first.
              </p>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Intensity
              {condition ? ` (threshold ${condition.threshold} ${condition.unit})` : ""}
            </label>
            <div className="relative">
              <input
                className="input-premium pr-20"
                type="number"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                min="0"
              />
              {condition?.unit && (
                <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-zinc-400">
                  {condition.unit}
                </span>
              )}
            </div>
          </div>
        </div>

        <div>
          <label className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Condition
          </label>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {conditionOptions.map((opt) => {
              const Icon = opt.icon;
              const selected = condition?.key === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setCondition(opt)}
                  className={`inline-flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-all duration-150 ${
                    selected
                      ? "border-zinc-950 bg-zinc-950 text-white shadow-sm dark:border-orange-200 dark:bg-zinc-100 dark:text-zinc-950"
                      : "border-zinc-200 bg-zinc-50/70 text-zinc-700 hover:border-zinc-300 hover:bg-white dark:border-white/10 dark:bg-zinc-800/60 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="submit"
          disabled={loading || city === "" || !condition || cities.length === 0}
          className="btn-primary w-full py-3.5"
        >
          <Play className={`h-4 w-4 text-[#fb923c] dark:text-zinc-950 ${loading ? "animate-pulse" : ""}`} />
          {loading ? "Simulating..." : "Simulate"}
        </button>
      </form>

      {loading && (
        <div className="mt-5 rounded-2xl border border-orange-500/20 bg-orange-500/[0.06] p-4">
          {["Snapshot saved","Riders matched","4-layer fraud scored","Tiered payouts dispatched"].map((step,index)=>(
            <Motion.div key={step} initial={{opacity:.25,x:-4}} animate={{opacity:1,x:0}} transition={{delay:index*.32}} className="flex min-h-9 items-center gap-3 text-xs text-zinc-300">
              <Motion.span animate={{scale:[1,.75,1]}} transition={{repeat:Infinity,duration:1.4,delay:index*.18}} className={`h-2 w-2 rounded-full ${index===3?"bg-emerald-500":"bg-orange-500"}`} />
              <span className="font-mono">{step}</span>
            </Motion.div>
          ))}
        </div>
      )}

      {summary && (
        <div className="mt-5 flex items-start gap-3 rounded-2xl border border-zinc-300 bg-zinc-100 p-4 dark:border-zinc-700 dark:bg-zinc-500/10">
          <Cloud className="mt-0.5 h-5 w-5 shrink-0 text-zinc-800 dark:text-zinc-200" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-zinc-800 dark:text-zinc-200">
              Complete
            </p>
            <p className="mt-0.5 text-xs text-zinc-800 dark:text-zinc-200">
              {summary.city} · {summary.condition.label} · {summary.claimsCreated} claims ·{" "}
              {summary.claimStatuses?.pendingApproval || 0} pending ·{" "}
              {summary.claimStatuses?.underReview || 0} review
            </p>
            {summary?.warning && (
              <p className="mt-1 text-xs font-medium text-amber-800 dark:text-amber-300">
                {summary.warning}
              </p>
            )}
            {(metaError || activeCitiesError) && (
              <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                <span>Unable to load simulator metadata.</span>
                <button
                  type="button"
                  onClick={() => {
                    if (metaError) retryMeta();
                    if (activeCitiesError) loadActiveCities();
                  }}
                  className="font-semibold underline"
                >
                  Retry
                </button>
              </div>
            )}
            {summary?.claimedUsers?.length > 0 && (
              <ul className="mt-2 space-y-0.5 text-xs text-zinc-600 dark:text-zinc-300">
                {summary.claimedUsers.map((u, idx) => (
                  <li key={`${u.userId || idx}`}>
                    • {u.email || u.userId} — {u.claimsCreated} claim(s)
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default TriggerSimulator;
