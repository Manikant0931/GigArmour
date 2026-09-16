import { ShieldAlert, ShieldCheck, Activity } from "lucide-react";

const tierStyles = {
  low: {
    pill: "bg-[#ea580c]/15 text-[#fb923c] ring-1 ring-orange-200",
    bar: "bg-[#ea580c]",
    Icon: ShieldCheck
  },
  medium: {
    pill: "bg-zinc-500/15 text-zinc-200 ring-1 ring-zinc-600",
    bar: "bg-zinc-500",
    Icon: Activity
  },
  high: {
    pill: "bg-zinc-800 text-zinc-100 ring-1 ring-zinc-600",
    bar: "bg-zinc-300",
    Icon: ShieldAlert
  }
};

const RiskBadge = ({ tier = "medium", score = 0 }) => {
  const style = tierStyles[tier] || tierStyles.medium;
  const Icon = style.Icon;
  const safeScore = Math.max(0, Math.min(100, Number(score) || 0));

  return (
    <div className="rounded-xl border border-zinc-700/80 bg-zinc-800/60 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-300">
            Live Risk Tier
          </p>
          <p className="mt-1.5 text-2xl font-bold capitalize text-white">
            {tier}
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold capitalize ${style.pill}`}
        >
          <Icon className="h-3.5 w-3.5" />
          {tier} risk
        </span>
      </div>

      <div className="mt-4">
        <div className="mb-1.5 flex items-center justify-between text-xs text-zinc-300">
          <span>Risk Index</span>
          <span className="tabular-nums font-semibold text-white">{safeScore}/100</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className={`h-full rounded-full transition-all duration-500 ${style.bar}`}
            style={{ width: `${safeScore}%` }}
          />
        </div>
      </div>
    </div>
  );
};

export default RiskBadge;
