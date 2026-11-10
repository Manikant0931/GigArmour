import { useEffect, useState } from "react";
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
import BrandLogo from "../components/BrandLogo";
import Navbar from "../components/Navbar";
import PremiumDisplay from "../components/PremiumDisplay";
import RiskBadge from "../components/RiskBadge";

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

const Landing = () => {
  const { isSignedIn, isAdmin } = useAuth();
  const [meta, setMeta] = useState(null);
  const [previewEstimate, setPreviewEstimate] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const loadMeta = async () => {
      try {
        const res = await api.get("/policies/meta");
        if (!active) return;
        setMeta(res.data);

        if (res.data?.defaultCity && res.data?.defaultPlan) {
          const estRes = await api.post("/policies/estimate-premium", {
            city: res.data.defaultCity,
            plan: res.data.defaultPlan
          });
          if (active) {
            setPreviewEstimate(estRes.data);
          }
        }
      } catch (err) {
        console.error("[Landing] Failed to fetch live metadata:", err.message);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadMeta();
    return () => {
      active = false;
    };
  }, []);

  const plans = meta?.plans || [];
  const platforms = meta?.platforms || [];
  const triggerEntries = Object.entries(meta?.triggers || {});
  const citiesCount = meta?.cities?.length || 0;

  return (
    <div className="min-h-screen text-zinc-900 dark:text-zinc-100">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl px-5 pb-20 pt-10 sm:px-6 lg:pt-16">
        {/* Hero */}
        <section className="grid items-center gap-10 lg:grid-cols-[1.15fr_0.85fr] lg:gap-14">
          <div>
            <div className="inline-flex items-center gap-2 rounded-md border border-zinc-300 bg-white px-3 py-1 text-xs font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200">
              Live Tomorrow.io triggers · Manual admin payouts
            </div>

            <h1 className="mt-5 text-4xl font-bold leading-[1.1] tracking-tight text-zinc-950 dark:text-white sm:text-5xl">
              Income protection for every rain, heat, and smog shift.
            </h1>

            <p className="mt-4 max-w-lg text-base leading-relaxed text-zinc-600 dark:text-zinc-300">
              Automatic weather-triggered income cover for delivery workers. Zero paperwork.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              {isSignedIn ? (
                isAdmin ? (
                  <Link to="/admin" className="btn-primary px-6 py-3 text-sm">
                    Open Admin Console
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <>
                    <Link to="/dashboard" className="btn-primary px-6 py-3 text-sm">
                      Go to dashboard
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                    <Link to="/policy" className="btn-secondary px-5 py-3 text-sm">
                      View &amp; buy plans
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
                  {loading ? "—" : triggerEntries.length}
                </p>
                <p className="mt-0.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Live weather triggers
                </p>
              </div>
              <div>
                <p className="font-display tabular-nums text-2xl font-bold text-zinc-950 dark:text-white">
                  {loading ? "—" : citiesCount}
                </p>
                <p className="mt-0.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Monitored cities
                </p>
              </div>
              <div>
                <p className="font-display tabular-nums text-2xl font-bold text-zinc-950 dark:text-white">
                  {loading ? "—" : plans.length}
                </p>
                <p className="mt-0.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Weekly plan tiers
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
                    <p className="text-xs font-semibold text-white">Live Quote Preview</p>
                    <p className="text-[11px] text-zinc-300">
                      {previewEstimate?.city || meta?.defaultCity || "Loading..."} ·{" "}
                      {previewEstimate?.plan
                        ? `${previewEstimate.plan} plan`
                        : "Live API estimate"}
                    </p>
                  </div>
                </div>
                <span className="rounded-md border border-orange-200 bg-[#ea580c]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#fb923c]">
                  Live API
                </span>
              </div>

              {loading || !previewEstimate ? (
                <div className="space-y-4">
                  <div className="h-28 animate-pulse rounded-2xl bg-white/10" />
                  <div className="h-28 animate-pulse rounded-2xl bg-white/10" />
                </div>
              ) : (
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
              )}

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Platforms
                  </p>
                  <p className="mt-1 truncate text-xs font-medium text-white">
                    {platforms.length > 0 ? platforms.join(", ") : "Loading..."}
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Pricing Model
                  </p>
                  <p className="mt-1 text-xs font-medium text-white">
                    Dynamic weekly risk
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Trust strip */}
        <section className="mt-16 grid gap-4 sm:grid-cols-3">
          {[
            {
              icon: Zap,
              title: "Auto-Detection",
              desc: "Live weather thresholds trigger claims automatically."
            },
            {
              icon: Lock,
              title: "4-Layer Fraud Shield",
              desc: "Risk scoring and admin approval protect every payout."
            },
            {
              icon: Wallet,
              title: "Weekly Pricing",
              desc: "Clear, risk-adjusted quotes with fixed payout tables."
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
        <section className="mt-20">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#c2410c] dark:text-[#fb923c]">
              How It Works
            </p>
            <h2 className="font-display mt-2 text-3xl font-bold text-zinc-950 dark:text-white sm:text-4xl">
              From sign-up to payout in three simple steps
            </h2>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {[
              {
                step: "01",
                title: "Pick a plan",
                desc: "Choose a weekly tier based on your city and shift."
              },
              {
                step: "02",
                title: "Live monitoring",
                desc: "We track rain, heat, visibility, and AQI in your zone."
              },
              {
                step: "03",
                title: "Get paid",
                desc: "Verified claims are paid manually by admin to your UPI or bank."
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

        {/* Live Triggers Grid */}
        <section className="mt-20">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#c2410c] dark:text-[#fb923c]">
                Parametric Coverage
              </p>
              <h2 className="font-display mt-2 text-3xl font-bold text-zinc-950 dark:text-white sm:text-4xl">
                Live disruption triggers
              </h2>
            </div>
            <Link
              to="/register"
              className="text-sm font-semibold text-[#c2410c] hover:text-[#c2410c] dark:text-[#fb923c]"
            >
              Explore plan multipliers →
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

        {/* Live Plans Preview */}
        <section className="mt-20">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#c2410c] dark:text-[#fb923c]">
              Weekly Plans
            </p>
            <h2 className="font-display mt-2 text-3xl font-bold text-zinc-950 dark:text-white sm:text-4xl">
              Coverage scaled to how you ride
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
                      {plan.weeklyPrice != null && (
                        <p
                          className={`font-display tabular-nums mt-2 text-3xl font-bold ${
                            style.featured ? "text-white" : "text-zinc-950 dark:text-white"
                          }`}
                        >
                          ₹{plan.weeklyPrice}
                          <span
                            className={`ml-1 text-xs font-normal ${
                              style.featured ? "text-zinc-300" : "text-zinc-500 dark:text-zinc-400"
                            }`}
                          >
                            /week
                          </span>
                        </p>
                      )}
                      <p
                        className={`mt-2 text-sm leading-relaxed ${
                          style.featured ? "text-zinc-300" : "text-zinc-600 dark:text-zinc-300"
                        }`}
                      >
                        {plan.description}
                      </p>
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
                          {triggerCount} active weather &amp; AQI triggers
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
                          Manual UPI or bank payout trail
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
                          Manage in Admin Console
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
                Protect next week&apos;s earnings today.
              </h2>
              <p className="mt-2 text-sm text-zinc-300">
                {platforms.length > 0 ? platforms.join(", ") : "All major platforms"} · {citiesCount > 0 ? `${citiesCount} cities` : "India"}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              {isSignedIn ? (
                isAdmin ? (
                  <Link to="/admin" className="btn-emerald px-6 py-3 text-sm">
                    Open Admin Console
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <>
                    <Link to="/policy" className="btn-emerald px-6 py-3 text-sm">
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
                <Link to="/register" className="btn-emerald px-6 py-3 text-sm">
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
