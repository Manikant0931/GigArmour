import { ShieldAlert } from "lucide-react";

const AdminIdleModal = ({
  open,
  secondsLeft,
  extending = false,
  onStaySignedIn,
  onLogout
}) => {
  if (!open) return null;

  const clampedSeconds = Math.max(0, Math.ceil(Number(secondsLeft) || 0));

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="admin-idle-title"
      aria-describedby="admin-idle-desc"
    >
      <div className="fixed inset-0 bg-zinc-950/70 backdrop-blur-sm" />
      <div className="relative z-10 w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl dark:border-zinc-800 dark:bg-[#121418]">
        <div className="flex items-start gap-3.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[#c2410c] ring-1 ring-orange-200 dark:bg-[#ea580c]/15 dark:text-[#fb923c] dark:ring-orange-500/30">
            <ShieldAlert className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2
              id="admin-idle-title"
              className="text-base font-bold text-zinc-950 dark:text-white"
            >
              Session Locking Soon
            </h2>
            <p
              id="admin-idle-desc"
              className="mt-1 text-sm text-zinc-600 dark:text-zinc-300"
            >
              For security, your admin session will lock in{" "}
              <span className="tabular-nums font-mono font-bold text-zinc-950 dark:text-white">
                {clampedSeconds}s
              </span>
              .
            </p>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onLogout}
            disabled={extending}
            className="btn-secondary px-4 py-2 text-xs"
          >
            Log Out Now
          </button>
          <button
            type="button"
            onClick={onStaySignedIn}
            disabled={extending}
            className="btn-primary px-4 py-2 text-xs"
          >
            {extending ? "Extending..." : "Stay Signed In"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default AdminIdleModal;
