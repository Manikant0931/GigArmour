import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  ShieldAlert,
  X,
  XCircle
} from "lucide-react";

import api from "../api/axios";

const formatDateTime = (value) => {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
};

const formatLabel = (key) =>
  String(key || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

const ClaimDetailDrawer = ({ claimId, onClose, onActionComplete }) => {
  const [claim, setClaim] = useState(null);
  const [loading, setLoading] = useState(true);
  const [approvedAmount, setApprovedAmount] = useState("");
  const [adminNote, setAdminNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const res = await api.get(`/claims/${claimId}`);
        const data = res.data?.claim || res.data;
        if (!active) return;
        setClaim(data);
        setApprovedAmount(String(data?.claimAmount || ""));
      } catch (err) {
        toast.error(err.response?.data?.message || "Failed to load claim details");
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [claimId]);

  const canAdjudicate =
    claim && ["pending_approval", "under_review"].includes(claim.status);

  const handleDecision = async (decision) => {
    if (!adminNote.trim()) {
      toast.error("Please add an admin review note before deciding");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        decision,
        adminNote: adminNote.trim()
      };
      if (decision === "approved") {
        payload.approvedAmount = Number(approvedAmount);
      }
      const res = await api.patch(`/claims/${claimId}/approve-fund`, payload);
      toast.success(res.data?.message || `Claim ${decision}`);
      onActionComplete?.();
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || "Decision failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleProcessPayout = async () => {
    setSubmitting(true);
    try {
      await api.post(`/payout/process/${claimId}`);
      toast.success("Payout processing initiated");
      onActionComplete?.();
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || "Payout processing failed");
    } finally {
      setSubmitting(false);
    }
  };

  const fraudLayers = claim?.fraudDetails?.layers || claim?.fraudLayers || null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      <div
        className="absolute inset-0 bg-zinc-950/50 backdrop-blur-[2px]"
        onClick={onClose}
      />

      <div className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-[#131519]">
        <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4 dark:border-zinc-800">
          <div>
            <p className="font-mono text-xs font-medium text-zinc-500 dark:text-zinc-400">
              CLAIM #{claimId?.slice(-8)}
            </p>
            <h2 className="text-lg font-bold text-zinc-950 dark:text-white">
              Claim Inspection &amp; Fraud Review
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {loading ? (
            <div className="space-y-3">
              <div className="h-24 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800" />
              <div className="h-32 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800" />
              <div className="h-32 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800" />
            </div>
          ) : !claim ? (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">Claim not found.</p>
          ) : (
            <>
              {/* Key Metrics */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-[#0b0c0e]">
                  <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    Trigger
                  </p>
                  <p className="mt-1 text-sm font-semibold text-zinc-900 dark:text-white">
                    {formatLabel(claim.triggerType)}
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-[#0b0c0e]">
                  <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    Claim Amount
                  </p>
                  <p className="tabular-nums mt-1 text-sm font-bold text-zinc-900 dark:text-white">
                    ₹{claim.claimAmount || 0}
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-[#0b0c0e]">
                  <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    Fraud Score
                  </p>
                  <p className="tabular-nums mt-1 text-sm font-bold text-zinc-900 dark:text-white">
                    {claim.fraudRiskScore ?? 0} / 100
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-[#0b0c0e]">
                  <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    Status
                  </p>
                  <p className="mt-1 text-sm font-semibold text-zinc-900 dark:text-white">
                    {formatLabel(claim.status)}
                  </p>
                </div>
              </div>

              {/* Weather Evidence */}
              <div className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Weather Trigger Evidence
                </h3>
                <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <span className="text-zinc-600 dark:text-zinc-400">Observed value:</span>{" "}
                    <span className="font-mono font-semibold text-zinc-950 dark:text-white">
                      {claim.triggerValue?.toFixed?.(2) ?? claim.triggerValue ?? "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-600 dark:text-zinc-400">Threshold:</span>{" "}
                    <span className="font-mono font-semibold text-zinc-950 dark:text-white">
                      {claim.threshold ?? "—"}
                    </span>
                  </div>
                </div>
              </div>

              {/* 4-Layer Fraud Assessment */}
              <div className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-zinc-700 dark:text-zinc-300" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    4-Layer Fraud Assessment
                  </h3>
                </div>

                {claim.fraudFlags?.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {claim.fraudFlags.map((flag) => (
                      <span
                        key={flag}
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-zinc-100 px-2.5 py-1 font-mono text-[11px] font-medium text-zinc-800 dark:border-zinc-700 dark:bg-zinc-500/15 dark:text-zinc-200"
                      >
                        <AlertTriangle className="h-3 w-3" />
                        {flag}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2.5 text-sm text-[#c2410c] dark:text-[#fb923c]">
                    No fraud flags raised on this claim.
                  </p>
                )}

                {fraudLayers && (
                  <pre className="mt-3 overflow-x-auto rounded-lg bg-zinc-50 p-3 font-mono text-[11px] text-zinc-700 dark:bg-[#0b0c0e] dark:text-zinc-300">
                    {JSON.stringify(fraudLayers, null, 2)}
                  </pre>
                )}
              </div>

              {/* Appeal Context */}
              {claim.appeal?.isAppealed && (
                <div className="rounded-xl border border-zinc-300 bg-zinc-100 p-4 dark:border-zinc-700 dark:bg-zinc-500/10">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-800 dark:text-zinc-200">
                    Worker Appeal ({claim.appeal.decision})
                  </h3>
                  <p className="mt-2 text-sm text-zinc-800 dark:text-zinc-200">
                    {claim.appeal.reason}
                  </p>
                  {claim.appeal.evidenceNotes && (
                    <p className="mt-1.5 text-xs text-zinc-800 dark:text-zinc-200">
                      Notes: {claim.appeal.evidenceNotes}
                    </p>
                  )}
                </div>
              )}

              {/* Fund Approval & Payout Info */}
              <div className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Fund Approval &amp; Payout Status
                </h3>
                <div className="mt-3 space-y-1.5 text-sm text-zinc-700 dark:text-zinc-300">
                  <p>
                    Approval status:{" "}
                    <strong className="capitalize text-zinc-950 dark:text-white">
                      {claim.fundApproval?.status || "pending"}
                    </strong>
                  </p>
                  <p>
                    Payment status:{" "}
                    <strong className="text-zinc-950 dark:text-white">
                      {formatLabel(claim.paymentStatus)}
                    </strong>
                  </p>
                  {claim.fundApproval?.approvedAmount > 0 && (
                    <p>
                      Approved amount:{" "}
                      <strong className="tabular-nums text-zinc-950 dark:text-white">
                        ₹{claim.fundApproval.approvedAmount}
                      </strong>
                    </p>
                  )}
                  {claim.fundApproval?.reviewedByName && (
                    <p>
                      Reviewed by:{" "}
                      <strong className="text-zinc-950 dark:text-white">
                        {claim.fundApproval.reviewedByName}
                      </strong>
                    </p>
                  )}
                  {claim.utr && (
                    <p className="font-mono text-xs">UTR: {claim.utr}</p>
                  )}
                </div>

                {claim.status === "approved" && claim.paymentStatus !== "processed" && (
                  <button
                    type="button"
                    onClick={handleProcessPayout}
                    disabled={submitting}
                    className="btn-primary mt-4 w-full py-2 text-xs"
                  >
                    <CreditCard className="h-4 w-4" />
                    Dispatch Payout Now
                  </button>
                )}
              </div>

              {/* Status History */}
              {claim.statusHistory?.length > 0 && (
                <div>
                  <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Audit Timeline
                  </h3>
                  <div className="space-y-3 border-l-2 border-zinc-200 pl-4 dark:border-zinc-700">
                    {claim.statusHistory.map((entry, i) => (
                      <div key={i}>
                        <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                          {entry.title}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          {formatDateTime(entry.timestamp)} · {entry.actorRole || "system"}
                        </p>
                        {entry.note && (
                          <p className="mt-0.5 text-xs text-zinc-700 dark:text-zinc-300">
                            {entry.note}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Fund Approval Form */}
              {canAdjudicate && (
                <div className="rounded-xl border border-zinc-300 bg-zinc-50 p-4 dark:border-zinc-700 dark:bg-[#0b0c0e]">
                  <h3 className="text-sm font-bold text-zinc-950 dark:text-white">
                    Adjudicate Claim
                  </h3>
                  <div className="mt-3 space-y-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                        Approved Amount (₹1 – ₹{claim.claimAmount})
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={claim.claimAmount}
                        value={approvedAmount}
                        onChange={(e) => setApprovedAmount(e.target.value)}
                        className="input-premium tabular-nums py-2"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                        Admin Note (required)
                      </label>
                      <textarea
                        rows={3}
                        value={adminNote}
                        onChange={(e) => setAdminNote(e.target.value)}
                        placeholder="Record verification rationale for the audit log..."
                        className="input-premium resize-none py-2"
                      />
                    </div>
                    <div className="flex gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => handleDecision("approved")}
                        disabled={submitting}
                        className="btn-emerald flex-1 py-2.5 text-xs"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Approve &amp; Release
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDecision("rejected")}
                        disabled={submitting}
                        className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
                      >
                        <XCircle className="h-4 w-4" />
                        Reject Claim
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default ClaimDetailDrawer;
