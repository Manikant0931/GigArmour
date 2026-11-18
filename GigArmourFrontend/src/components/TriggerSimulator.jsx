import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Play, Cloud, Thermometer, Droplets, Eye, CloudDrizzle } from "lucide-react";

import api from "../api/axios";
import { useAuth } from "../context/AuthContext";

const triggerIconMap = {
  heavy_rain: CloudDrizzle,
  extreme_heat: Thermometer,
  flood_risk: Droplets,
  low_visibility: Eye,
  aqi_spike: Cloud
};

const TriggerSimulator = () => {
  const { user } = useAuth();
  const isVisible = user?.role === "admin" || import.meta.env.DEV;
  const [city, setCity] = useState("");
  const [cities, setCities] = useState([]);
  const [conditionOptions, setConditionOptions] = useState([]);
  const [condition, setCondition] = useState(null);
  const [value, setValue] = useState("");
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [citiesLoading, setCitiesLoading] = useState(true);

  useEffect(() => {
    if (!isVisible) {
      return;
    }

    const fetchData = async () => {
      try {
        setCitiesLoading(true);
        const [citiesRes, metaRes] = await Promise.all([
          api.get("/weather/active-cities"),
          api.get("/policies/meta")
        ]);

        const list = citiesRes.data?.cities || [];
        const activeCities = list.filter((item) => item.isActive === true);
        setCities(activeCities);
        if (activeCities.length > 0) {
          setCity(activeCities[0].name);
        }

        const options = Object.entries(metaRes.data?.triggers || {}).map(([key, t]) => ({
          key,
          label: t.label || key,
          icon: triggerIconMap[key] || Cloud,
          threshold: t.threshold ?? 0,
          operator: t.operator || "gt",
          unit: t.unit || ""
        }));
        setConditionOptions(options);
        if (options.length > 0) {
          setCondition(options[0]);
          setValue(String(options[0].operator === "lt" ? Math.max(0, options[0].threshold - 10) : options[0].threshold + 10));
        }
      } catch (error) {
        console.error("[TriggerSimulator] Error loading simulator metadata:", error);
      } finally {
        setCitiesLoading(false);
      }
    };

    fetchData();
  }, [isVisible]);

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

  const helperText = useMemo(() => {
    if (!summary || !condition) {
      return null;
    }
    const claimsCreated = summary.claimsCreated || 0;
    const pendingApproval = summary.claimStatuses?.pendingApproval || 0;
    const underReview = summary.claimStatuses?.underReview || 0;

    return `Simulated ${summary.condition.label} in ${summary.city}: ${claimsCreated} claim(s) created (${pendingApproval} awaiting approval, ${underReview} under review).`;
  }, [summary, condition]);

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
            Trigger Simulator
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Thresholds loaded live from database plan definitions.
          </p>
        </div>
      </div>

      <form className="space-y-5" onSubmit={handleSubmit}>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              City with Active Policies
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
                  {option.name} ({option.activePolicies || 0} policy)
                </option>
              ))}
            </select>
            {cities.length === 0 && !citiesLoading && (
              <p className="mt-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200">
                No cities with active policies. Purchase a policy first.
              </p>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Trigger Value
              {condition ? ` (threshold ${condition.threshold} ${condition.unit})` : ""}
            </label>
            <div className="relative">
              <input
                className="input-premium tabular-nums pr-20"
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
            Weather Condition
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
          {loading ? "Running Simulation..." : "Run Simulation"}
        </button>
      </form>

      {helperText && (
        <div className="mt-5 flex items-start gap-3 rounded-2xl border border-zinc-300 bg-zinc-100 p-4 dark:border-zinc-700 dark:bg-zinc-500/10">
          <Cloud className="mt-0.5 h-5 w-5 shrink-0 text-zinc-800 dark:text-zinc-200" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-zinc-800 dark:text-zinc-200">
              Simulation Complete
            </p>
            <p className="mt-0.5 text-xs text-zinc-800 dark:text-zinc-200">{helperText}</p>
            {summary?.warning && (
              <p className="mt-1 text-xs font-medium text-amber-800 dark:text-amber-300">
                {summary.warning}
              </p>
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
