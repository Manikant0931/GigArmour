import { ShieldCheck } from "lucide-react";

const PremiumDisplay = ({ amount, tier }) => {
  return (
    <div className="rounded-xl border border-zinc-700/80 bg-zinc-800/60 p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#fb923c]">
          Weekly Premium
        </p>
        <span className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2.5 py-0.5 text-[11px] font-medium capitalize text-zinc-200">
          <ShieldCheck className="h-3 w-3 text-[#fb923c]" />
          {tier} tier
        </span>
      </div>
      <div className="mt-3 flex items-baseline gap-1.5">
        <span className="tabular-nums text-4xl font-bold tracking-tight text-white">
          ₹{amount}
        </span>
        <span className="text-sm font-medium text-zinc-300">/ week</span>
      </div>
      <p className="mt-2 text-xs text-zinc-300">
        Dynamic pricing from city exposure &amp; real-time weather
      </p>
    </div>
  );
};

export default PremiumDisplay;
