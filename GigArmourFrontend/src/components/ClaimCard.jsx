import { useState } from "react";
import {
  ChevronDown,
  CloudRain,
  Droplets,
  Eye,
  ShieldAlert,
  Thermometer,
  Wind,
  Zap
} from "lucide-react";

const triggerIcons = {
  heavy_rain: { icon: CloudRain, accent: "bg-zinc-100 text-zinc-800 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-700" },
  extreme_heat: { icon: Thermometer, accent: "bg-zinc-100 text-zinc-800 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-700" },
  flood_risk: { icon: Droplets, accent: "bg-zinc-100 text-zinc-800 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-700" },
  low_visibility: { icon: Eye, accent: "bg-zinc-100 text-zinc-700 ring-zinc-200 dark:bg-white/10 dark:text-zinc-200 dark:ring-white/15" },
  aqi_spike: { icon: Wind, accent: "bg-zinc-100 text-zinc-800 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-700" }
};

const statusConfig = {
  paid: { label: "Paid", color: "bg-orange-50 text-[#c2410c] ring-orange-200 dark:bg-[#ea580c]/15 dark:text-[#fb923c] dark:ring-orange-500/30", dot: "bg-[#ea580c]" },
  provisional: { label: "Provisional", color: "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/30", dot: "bg-amber-500" },
  held: { label: "Held", color: "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/30", dot: "bg-rose-500" },
  appealed: { label: "Appealed", color: "bg-orange-50 text-orange-800 ring-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:ring-orange-400/30", dot: "bg-orange-500" },
  pending_approval: { label: "Pending", color: "bg-zinc-100 text-zinc-800 ring-zinc-300 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-700", dot: "bg-zinc-500" },
  under_review: { label: "Review", color: "bg-zinc-100 text-zinc-800 ring-zinc-300 dark:bg-zinc-500/15 dark:text-zinc-200 dark:ring-zinc-600", dot: "bg-zinc-500" },
  rejected: { label: "Rejected", color: "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/30", dot: "bg-rose-500" },
  approved: { label: "Approved", color: "bg-orange-50 text-[#c2410c] ring-orange-200 dark:bg-[#ea580c]/15 dark:text-[#fb923c] dark:ring-orange-500/30", dot: "bg-[#ea580c]" }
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

const formatTime = (value) => {
  if (!value) return "--";
  return new Date(value).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit"
  });
};

const ClaimCard = ({ claim, onAppeal }) => {
  const [expanded, setExpanded] = useState(false);

  const status = claim?.status || "pending_approval";
  const cfg = statusConfig[status] || statusConfig.pending_approval;
  const iconStyle = triggerIcons[claim?.triggerType] || {
    icon: Zap,
    accent: "bg-zinc-100 text-zinc-700 ring-zinc-200 dark:bg-white/10 dark:text-zinc-200 dark:ring-white/15"
  };
  const TriggerIcon = iconStyle.icon;

  const claimAmount = claim?.claimAmount || claim?.payoutAmount || 0;
  const canAppeal = claim?.canAppeal === true;

  return (
    <div className="card-premium p-5 transition hover:border-zinc-300/90 dark:hover:border-white/20 sm:p-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3.5">
          <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ring-1 ${iconStyle.accent}`}>
            <TriggerIcon className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
              {formatLabel(claim?.triggerType) || "Trigger"}
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {formatDate(claim?.createdAt)} · {formatTime(claim?.createdAt)}
            </p>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end sm:gap-1.5">
          <p className="font-display tabular-nums text-2xl font-bold text-zinc-950 dark:text-white">
            ₹{claimAmount}
          </p>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ${cfg.color}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
            {cfg.label}
          </span>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-4 dark:border-white/10 dark:bg-zinc-950/50">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Observed Value
          </p>
          <p className="font-display tabular-nums mt-1 text-base font-bold text-zinc-900 dark:text-white">
            {claim?.triggerValue?.toFixed(2) ?? "--"}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Policy Threshold
          </p>
          <p className="font-display tabular-nums mt-1 text-base font-bold text-zinc-900 dark:text-white">
            {claim?.threshold ?? "--"}
          </p>
        </div>
      </div>

      {(status === "provisional" || claim?.payoutBreakdown?.instantAmount) && (
        <div className="mt-4 rounded-2xl border border-amber-200/80 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-500/10">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-amber-900 dark:text-amber-200">Payout split</span>
            <span className="font-mono text-amber-700 dark:text-amber-300">
              ₹{claim?.payoutBreakdown?.instantAmount || Math.round(claimAmount * 0.7)} / ₹{claim?.payoutBreakdown?.pendingAmount || Math.round(claimAmount * 0.3)}
            </span>
          </div>
          <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <div className="h-full w-[70%] bg-emerald-500" />
            <div className="h-full w-[30%] bg-amber-500" />
          </div>
          <p className="mt-2 text-[11px] text-amber-800/80 dark:text-amber-200/80">70% now · 30% after review</p>
        </div>
      )}
      {status === "pending_approval" && (
        <div className="mt-4 rounded-xl border border-zinc-300 bg-zinc-100 px-4 py-3 text-xs font-medium text-zinc-800 dark:border-zinc-700 dark:bg-zinc-500/10 dark:text-zinc-200">
          Verified · pending approval.
        </div>
      )}
      {status === "under_review" && (
        <div className="mt-4 rounded-xl border border-zinc-300 bg-zinc-100 px-4 py-3 text-xs font-medium text-zinc-800 dark:border-zinc-700 dark:bg-zinc-500/10 dark:text-zinc-200">
          Manual review · payout held.
        </div>
      )}
      {status === "approved" && (
        <div className="mt-4 rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-xs font-medium text-[#c2410c] dark:border-orange-500/30 dark:bg-[#ea580c]/10 dark:text-[#fb923c]">
          ₹{claim?.fundApproval?.approvedAmount || claimAmount} approved · transfer pending.
        </div>
      )}
      {status === "paid" && (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
          <span className="font-semibold">Paid manually by admin</span>
          {claim?.utr ? <span className="ml-2 font-mono break-all">UTR: {claim.utr}</span> : null}
          {claim?.payoutSentAt ? (
            <span className="ml-2 text-[11px] opacity-80">
              · {formatDate(claim.payoutSentAt)}
            </span>
          ) : null}
        </div>
      )}
      {status === "rejected" && claim?.fundApproval?.adminNote && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50/80 px-4 py-3 text-xs font-medium text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          Admin note: {claim.fundApproval.adminNote}
        </div>
      )}
      {claim?.paymentStatus === "awaiting_upi" && status === "approved" && (
        <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          Add UPI details in Profile for payout.
        </div>
      )}

      {canAppeal && (
        <button
          type="button"
          onClick={() => onAppeal?.()}
          className="btn-secondary mt-4 w-full justify-center border-rose-200 text-rose-700 hover:border-rose-300 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-300 dark:hover:bg-rose-500/10"
        >
          <ShieldAlert className="h-4 w-4 shrink-0 text-rose-500" />
          Appeal claim
        </button>
      )}

      <div className="mt-4 border-t border-zinc-100 pt-3.5 dark:border-white/10">
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 transition hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white"
        >
          {expanded ? "Hide Timeline" : "View Timeline"}
          <ChevronDown
            className={`h-4 w-4 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`}
          />
        </button>

        {expanded && (
          <div className="mt-4 space-y-4 border-l-2 border-zinc-100 pl-5 dark:border-white/10">
            {(claim?.statusHistory || []).map((entry, idx) => (
              <div key={idx} className="relative">
                <span
                  className={`absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-white dark:ring-zinc-900 ${cfg.dot}`}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-white">
                    {entry.title}
                  </span>
                  <span className="text-[11px] text-zinc-400">
                    {formatDate(entry.timestamp)} · {formatTime(entry.timestamp)}
                  </span>
                </div>
                {entry.note && (
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    {entry.note}
                  </p>
                )}
              </div>
            ))}
            {claim?.appeal?.isAppealed && (
              <div className="relative">
                <span className="absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full bg-zinc-500 ring-4 ring-white dark:ring-zinc-900" />
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    Appeal{" "}
                    {claim.appeal.decision === "pending"
                      ? "Under Review"
                      : claim.appeal.decision === "overturned"
                        ? "Overturned"
                        : "Upheld"}
                  </span>
                  <span className="text-[11px] text-zinc-400">
                    {claim.appeal.submittedAt ? formatDate(claim.appeal.submittedAt) : ""}
                  </span>
                </div>
                {claim.appeal.adminNote && (
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    Admin note: {claim.appeal.adminNote}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default ClaimCard;
