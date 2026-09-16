import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CalendarDays,
  CloudRain,
  Droplets,
  Eye,
  ShieldCheck,
  Thermometer,
  Wind
} from "lucide-react";

import api from "../api/axios";
import Navbar from "../components/Navbar";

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

const PolicyPage = () => {
  const [activePolicy, setActivePolicy] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;

    const fetchPolicy = async () => {
      try {
        const response = await api.get("/policies/active");
        if (!isMounted) {
          return;
        }
        setActivePolicy(response.data?.policy || response.data || null);
      } catch (error) {
        console.error("Policy fetch error:", error);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    fetchPolicy();
    return () => {
      isMounted = false;
    };
  }, []);

  const coverageRows = useMemo(() => {
    if (!activePolicy?.coverageDetails) {
      return [];
    }

    return Object.entries(activePolicy.coverageDetails).map(([key, details]) => ({
      key,
      label: details?.label || formatLabel(key),
      ...(triggerIcons[key] || { icon: ShieldCheck, accent: "bg-zinc-100 text-zinc-700 dark:bg-white/10 dark:text-zinc-200" }),
      threshold: details?.threshold,
      unit: details?.unit,
      payout: details?.payout
    }));
  }, [activePolicy]);

  return (
    <div className="min-h-screen text-zinc-900 dark:text-zinc-100">
      <Navbar />
      <main className="mx-auto w-full max-w-5xl space-y-6 px-5 py-10 sm:px-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#c2410c] dark:text-[#fb923c]">
            Coverage Pass
          </p>
          <h1 className="font-display mt-1 text-3xl font-bold text-zinc-950 dark:text-white">
            Your Policy
          </h1>
          <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
            Review your active weekly coverage period, premium paid, and guaranteed trigger payouts.
          </p>
        </div>

        {loading ? (
          <div className="space-y-4">
            <div className="h-48 animate-pulse rounded-3xl bg-zinc-200/70 dark:bg-zinc-800/70" />
            <div className="h-64 animate-pulse rounded-3xl bg-white dark:bg-zinc-900/70" />
          </div>
        ) : activePolicy ? (
          <>
            <section className="card-dark p-7">
              <div className="relative z-10 flex flex-col justify-between gap-6 sm:flex-row sm:items-start">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md border border-orange-200 bg-[#ea580c]/15 px-2.5 py-1 text-xs font-semibold text-[#fb923c]">
                      Active Protection
                    </span>
                    <span className="rounded-md bg-white/10 px-2.5 py-1 text-xs font-semibold capitalize text-zinc-200">
                      {activePolicy.plan || "--"} plan
                    </span>
                  </div>
                  <h2 className="font-display mt-4 text-3xl font-bold capitalize text-white">
                    GigArmour {activePolicy.plan || ""} Shield
                  </h2>
                  <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm text-zinc-300">
                    <CalendarDays className="h-4 w-4 text-[#fb923c]" />
                    {formatDate(activePolicy.weekStartDate)} – {formatDate(activePolicy.weekEndDate)}
                  </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.06] px-6 py-4 backdrop-blur-md">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-400">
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
              <div className="border-b border-zinc-100 px-6 py-5 dark:border-white/10 sm:px-7">
                <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                  Covered Triggers &amp; Payouts
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  Each trigger is verified automatically against live Tomorrow.io telemetry.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-[0.15em] text-zinc-400 dark:bg-zinc-950/60">
                    <tr>
                      <th className="px-6 py-3.5 sm:px-7">Trigger</th>
                      <th className="px-6 py-3.5">Threshold</th>
                      <th className="px-6 py-3.5 text-right sm:px-7">Guaranteed Payout</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-white/5">
                    {coverageRows.map((row) => {
                      const Icon = row.icon;
                      return (
                        <tr key={row.key} className="transition hover:bg-zinc-50/60 dark:hover:bg-white/[0.03]">
                          <td className="px-6 py-4 sm:px-7">
                            <div className="flex items-center gap-3">
                              <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${row.accent}`}>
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
          </>
        ) : (
          <div className="card-premium flex flex-col items-center justify-center p-12 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-400 dark:bg-white/10">
              <ShieldCheck className="h-7 w-7" />
            </span>
            <h3 className="font-display mt-5 text-xl font-bold text-zinc-950 dark:text-white">
              No active policy yet
            </h3>
            <p className="mt-2 max-w-sm text-sm text-zinc-500 dark:text-zinc-400">
              Activate a weekly plan from your dashboard to unlock live weather protection and payout guarantees.
            </p>
            <Link to="/dashboard" className="btn-primary mt-6">
              Choose a weekly plan
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        )}
      </main>
    </div>
  );
};

export default PolicyPage;
