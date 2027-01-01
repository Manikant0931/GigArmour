import { useEffect, useState } from "react";
import { X, ShieldAlert } from "lucide-react";
import { useFormDraft } from "../hooks/useFormDraft";

const AppealDrawer = ({ claim, onClose, onSubmit }) => {
  const [draft, setDraft, clearDraft] = useFormDraft(
    `claim-appeal:${claim?._id || "unknown"}`,
    { reason: "", evidenceNotes: "" }
  );
  const reason = draft?.reason || "";
  const evidenceNotes = draft?.evidenceNotes || "";
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !submitting) onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, submitting]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < 15) {
      setSubmitError("Please write at least 15 characters explaining your appeal.");
      return;
    }
    setSubmitError("");
    setSubmitting(true);
    try {
      await onSubmit({
        reason: trimmed,
        evidenceNotes: evidenceNotes.trim() || undefined
      });
      clearDraft();
      onClose();
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || "Appeal submission failed.";
      setSubmitError(typeof msg === "string" ? msg : "Appeal submission failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const claimAmount = claim?.claimAmount || claim?.payoutAmount || 0;
  const reviewNote =
    claim?.fundApproval?.adminNote ||
    claim?.appeal?.adminNote ||
    "Additional review is required for this claim.";
  const claimStatus = claim?.status === "held" ? "Held" : "Rejected";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
    >
      <div
        className="absolute inset-0 bg-zinc-950/60 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="card-premium relative z-10 w-full max-w-lg overflow-hidden shadow-2xl">
        <div className="flex items-start justify-between border-b border-zinc-100 px-6 py-5 dark:border-white/10">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600 ring-1 ring-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/25">
              <ShieldAlert className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                Appeal Claim
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Add context for admin review.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          <div className="mb-5 rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-4 dark:border-white/10 dark:bg-zinc-950/50">
            <div className="grid grid-cols-3 gap-3 text-sm">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Trigger
                </p>
                <p className="mt-1 font-semibold capitalize text-zinc-900 dark:text-white">
                  {claim?.triggerType?.replace(/_/g, " ")}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Amount
                </p>
                <p className="tabular-nums mt-1 font-semibold text-zinc-900 dark:text-white">
                  ₹{claimAmount}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Status
                </p>
                <p className="mt-1 font-semibold text-rose-600 dark:text-rose-400">{claimStatus}</p>
              </div>
            </div>
            <div className="mt-3 border-t border-zinc-200/70 pt-3 dark:border-white/10">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Review Note
              </p>
              <p className="mt-1 text-xs italic text-zinc-600 dark:text-zinc-300">
                &ldquo;{reviewNote}&rdquo;
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {submitError && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                {submitError}
              </div>
            )}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Your Explanation
              </label>
              <textarea
                value={reason}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraft((prev) => ({ ...prev, reason: val }));
                  if (submitError) setSubmitError("");
                }}
                rows={4}
                className="input-premium resize-none"
                placeholder="Describe why you believe the rejection was incorrect (minimum 15 characters)..."
                minLength={15}
                maxLength={500}
              />
              <div className="mt-1 flex items-center justify-between text-[11px] tabular-nums text-zinc-400">
                <span>
                  {reason.trim().length < 15
                    ? `${15 - reason.trim().length} more character(s) needed`
                    : "Ready to submit"}
                </span>
                <span>{reason.length}/500</span>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Supporting Context (optional)
              </label>
              <textarea
                value={evidenceNotes}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraft((prev) => ({ ...prev, evidenceNotes: val }));
                }}
                rows={3}
                className="input-premium resize-none"
                placeholder="e.g., delivery zone, platform app activity, weather conditions..."
                maxLength={500}
              />
              <p className="mt-1 text-right text-[11px] tabular-nums text-zinc-400">
                {evidenceNotes.length}/500
              </p>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="btn-secondary flex-1"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || reason.trim().length < 15}
                className="flex-1 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? "Submitting..." : "Submit Appeal"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default AppealDrawer;
