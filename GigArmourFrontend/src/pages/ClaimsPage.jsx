import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { CheckCircle2, Clock, RefreshCw, ShieldAlert } from "lucide-react";

import api from "../api/axios";
import { useTheme } from "../context/ThemeContext";
import Navbar from "../components/Navbar";
import ClaimCard from "../components/ClaimCard";
import AppealDrawer from "../components/AppealDrawer";

const ClaimsPage = () => {
  const { isDark } = useTheme();
  const [claims, setClaims] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState("all");
  const [appealingClaim, setAppealingClaim] = useState(null);

  const fetchClaims = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filter !== "all") {
        params.set("status", filter);
      }
      const response = await api.get(`/claims/my-claims?${params.toString()}`);
      setClaims(response.data?.claims || []);
      setSummary(response.data?.summary || null);
    } catch (err) {
      setError("Failed to load claims. Please try again.");
      console.error("[ClaimsPage] Fetch error:", err.message);
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    fetchClaims();
  }, [fetchClaims]);

  useEffect(() => {
    const refreshVisibleClaims = () => {
      if (document.visibilityState === "visible") fetchClaims(false);
    };
    const intervalId = window.setInterval(refreshVisibleClaims, 15000);
    document.addEventListener("visibilitychange", refreshVisibleClaims);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", refreshVisibleClaims);
    };
  }, [fetchClaims]);

  const statusTabs = [
    { key: "all", label: "All" },
    { key: "paid", label: "Paid" },
    { key: "pending_approval", label: "Pending" },
    { key: "provisional", label: "Provisional" },
    { key: "held", label: "Held" },
    { key: "approved", label: "Approved" },
    { key: "under_review", label: "Review" },
    { key: "rejected", label: "Rejected" }
  ];

  const handleAppeal = async (claimId, payload) => {
    try {
      await api.post(`/claims/${claimId}/appeal`, payload);
      toast.success("Appeal submitted for admin review");
      setAppealingClaim(null);
      fetchClaims();
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        "Appeal submission failed.";
      toast.error(typeof msg === "string" ? msg : "Appeal submission failed.");
      setError(typeof msg === "string" ? msg : "Appeal submission failed.");
      throw err;
    }
  };

  const countByStatus = (status) => claims.filter((c) => c.status === status).length;
  const hasClaims = claims.length > 0;

  return (
    <div className={`${isDark ? "precision-shell" : ""} min-h-screen text-zinc-900 dark:text-zinc-100`}>
      <Navbar />
      <main className="mx-auto w-full max-w-5xl space-y-6 px-5 py-10 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display mt-1 text-3xl font-bold text-zinc-950 dark:text-white">
              Claims
            </h1>
          </div>
          <button
            type="button"
            onClick={fetchClaims}
            disabled={loading}
            className="btn-secondary"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {error && (
          <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-500/30 dark:bg-rose-500/10">
            <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
            <div>
              <p className="text-sm font-medium text-rose-800 dark:text-rose-300">{error}</p>
              <button
                type="button"
                onClick={fetchClaims}
                className="mt-1.5 text-xs font-semibold text-rose-600 hover:underline dark:text-rose-400"
              >
                Retry
              </button>
            </div>
          </div>
        )}

        {summary && (
          <div className="grid gap-4 md:grid-cols-3">
            <div className="card-premium p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Total Paid
                </p>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 text-[#c2410c] dark:bg-[#ea580c]/15 dark:text-[#fb923c]">
                  <CheckCircle2 className="h-5 w-5" />
                </span>
              </div>
              <p className="font-display tabular-nums mt-3 text-3xl font-bold text-zinc-950 dark:text-white">
                ₹{summary.totalPaidAmount || 0}
              </p>
            </div>
            <div className="card-premium p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Pending
                </p>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-100 text-zinc-800 dark:bg-zinc-500/15 dark:text-zinc-200">
                  <Clock className="h-5 w-5" />
                </span>
              </div>
              <p className="font-display tabular-nums mt-3 text-3xl font-bold text-zinc-950 dark:text-white">
                ₹{summary.pendingApprovalAmount || 0}
              </p>
            </div>
            <div className="card-premium p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Review
                </p>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
                  <ShieldAlert className="h-5 w-5" />
                </span>
              </div>
              <p className="font-display tabular-nums mt-3 text-3xl font-bold text-zinc-950 dark:text-white">
                {summary.underReviewCount || 0}
              </p>
            </div>
          </div>
        )}

        <div className="relative">
          <div className="no-scrollbar overflow-x-auto pb-1 pr-6 sm:pr-0">
            <div className="inline-flex gap-1 rounded-2xl border border-zinc-200/80 bg-white/90 p-1.5 shadow-sm dark:border-white/10 dark:bg-zinc-900/80 sm:gap-1.5">
              {statusTabs.map((tab) => {
                const isActive = filter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFilter(tab.key)}
                    className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold transition-all duration-150 sm:px-4 sm:py-2 ${
                      isActive
                        ? "bg-zinc-950 text-white shadow-sm dark:bg-zinc-100 dark:text-zinc-950"
                        : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-white"
                    }`}
                  >
                    {tab.label}
                    {isActive && countByStatus(tab.key) > 0 && (
                      <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] font-bold text-white dark:bg-zinc-900/15 dark:text-zinc-950">
                        {countByStatus(tab.key)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[#f6f6f7] to-transparent dark:from-[#090a0c] sm:hidden" />
        </div>

        <section className="space-y-4">
          <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
            History
          </h2>

          {loading ? (
            <div className="space-y-4">
              <div className="h-44 animate-pulse rounded-3xl bg-white dark:bg-zinc-900/70" />
              <div className="h-44 animate-pulse rounded-3xl bg-white dark:bg-zinc-900/70" />
            </div>
          ) : !hasClaims ? (
            <div className="card-premium p-12 text-center">
              <p className="font-display text-xl font-bold text-zinc-900 dark:text-white">
                {filter === "all" ? "No claims yet" : "No matching claims"}
              </p>
              <p className="mx-auto mt-2 max-w-sm text-xs text-zinc-500 dark:text-zinc-400">
                {filter === "all"
                  ? "Check live weather from your dashboard to verify disruptions in your zone."
                  : "Try switching status filters or check back after the next weather scan."}
              </p>
              <Link to="/dashboard" className="btn-secondary mt-5 inline-flex">
                Go to dashboard
              </Link>
            </div>
          ) : (
            <div className="grid gap-4">
              {claims.map((claim) => (
                <ClaimCard
                  key={claim._id}
                  claim={claim}
                  onAppeal={() => setAppealingClaim(claim)}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      {appealingClaim && (
        <AppealDrawer
          claim={appealingClaim}
          onClose={() => setAppealingClaim(null)}
          onSubmit={(payload) => handleAppeal(appealingClaim._id, payload)}
        />
      )}
    </div>
  );
};

export default ClaimsPage;
