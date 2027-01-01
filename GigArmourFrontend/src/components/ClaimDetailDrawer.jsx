import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import {
  AlertTriangle,
  Banknote,
  Building2,
  CheckCircle2,
  Copy,
  ShieldAlert,
  Smartphone,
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

const hasCompleteBank = (bank) =>
  Boolean(
    bank?.accountHolderName &&
      bank?.bankName &&
      bank?.accountNumber &&
      bank?.ifscCode
  );

const copyText = async (value, label) => {
  if (!value) return;
  try {
    await navigator.clipboard.writeText(String(value));
    toast.success(`${label} copied`);
  } catch {
    toast.error(`Unable to copy ${label}`);
  }
};

const ClaimDetailDrawer = ({ claimId, onClose, onActionComplete }) => {
  const [claim, setClaim] = useState(null);
  const [loading, setLoading] = useState(true);
  const [approvedAmount, setApprovedAmount] = useState("");
  const [adminNote, setAdminNote] = useState("");
  const [paidAmount, setPaidAmount] = useState("");
  const [payoutMode, setPayoutMode] = useState("UPI");
  const [utr, setUtr] = useState("");
  const [payoutNote, setPayoutNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [slaNow, setSlaNow] = useState(Date.now());

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const res = await api.get(`/claims/${claimId}`);
        const data = res.data?.claim || res.data;
        if (!active) return;
        setClaim(data);
        const totalAmount = Number(data?.claimAmount || 0);
        const paidAmount = Number(data?.payoutBreakdown?.paidAmount || 0);
        const moderate = data?.fraudRiskScore >= 31 && data?.fraudRiskScore <= 60;
        const targetAmt =
          moderate && paidAmount === 0
            ? data?.payoutBreakdown?.instantAmount || Math.round(totalAmount * 0.7)
            : Math.max(0, totalAmount - paidAmount);
        setApprovedAmount(String(data?.claimAmount || ""));
        setPaidAmount(String(targetAmt));

        const rider = data?.userId;
        const bankReady = hasCompleteBank(rider?.bankDetails);
        if (rider?.preferredPayoutMethod === "bank" && bankReady) {
          setPayoutMode("IMPS");
        } else if (rider?.upiId) {
          setPayoutMode("UPI");
        } else if (bankReady) {
          setPayoutMode("IMPS");
        }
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

  useEffect(() => {
    if (!claim?.reviewDueAt || claim.status !== "held") return undefined;
    const intervalId = window.setInterval(() => setSlaNow(Date.now()), 60000);
    return () => window.clearInterval(intervalId);
  }, [claim?.reviewDueAt, claim?.status]);

  const canAdjudicate =
    claim && ["pending_approval", "under_review", "held", "provisional"].includes(claim.status);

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
      if (decision === "approved") {
        const updated = res.data?.claim;
        if (updated) {
          setClaim((prev) => ({
            ...prev,
            ...updated,
            userId: prev?.userId
          }));
          const moderate = updated.fraudRiskScore >= 31 && updated.fraudRiskScore <= 60;
          setPaidAmount(
            String(
              moderate
                ? updated.payoutBreakdown?.instantAmount || Math.round(updated.claimAmount * 0.7)
                : updated.fundApproval?.approvedAmount || approvedAmount
            )
          );
        }
        onActionComplete?.();
      } else {
        onActionComplete?.();
        onClose();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Decision failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkPaid = async (e) => {
    e.preventDefault();
    const cleanUtr = utr.trim();
    if (cleanUtr.length < 4) {
      toast.error("Enter the UTR / transaction reference (at least 4 characters)");
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post(`/payout/mark-paid/${claimId}`, {
        amount: Number(paidAmount),
        mode: payoutMode,
        utr: cleanUtr,
        note: payoutNote.trim()
      });
      toast.success(res.data?.message || "Claim marked as Paid");
      onActionComplete?.();
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || "Unable to record manual payout");
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !submitting) onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, submitting]);

  const fraudAssessment = claim?.fraudAssessment || null;
  const layerScores = fraudAssessment?.layerScores || null;
  const fraudSignals = fraudAssessment?.signals || [];
  const rider = claim?.userId && typeof claim.userId === "object" ? claim.userId : null;
  const bankReady = hasCompleteBank(rider?.bankDetails);
  const approvedCap = Math.min(
    Number(claim?.fundApproval?.approvedAmount || claim?.claimAmount || 0),
    Number(claim?.claimAmount || 0)
  );
  const priorPaidAmount = Number(claim?.payoutBreakdown?.paidAmount || 0);
  const moderateRisk = claim?.fraudRiskScore >= 31 && claim?.fraudRiskScore <= 60;
  const releaseAt = claim?.payoutBreakdown?.pendingReleaseAt;
  const pendingReleased = !moderateRisk || !releaseAt || new Date(releaseAt).getTime() <= Date.now();
  const instantAmount = Number(
    claim?.payoutBreakdown?.instantAmount || Math.round(Number(claim?.claimAmount || 0) * 0.7)
  );
  const payoutLimit = pendingReleased
    ? Math.max(0, approvedCap - priorPaidAmount)
    : Math.max(0, Math.min(approvedCap - priorPaidAmount, instantAmount - priorPaidAmount));
  const latestPayout = claim?.payouts?.[0] || null;
  const reviewTimeLeft = claim?.reviewDueAt
    ? new Date(claim.reviewDueAt).getTime() - slaNow
    : null;
  const reviewSlaLabel =
    reviewTimeLeft == null
      ? ""
      : reviewTimeLeft <= 0
        ? "SLA overdue"
        : `${Math.floor(reviewTimeLeft / 3600000)}h ${Math.floor((reviewTimeLeft % 3600000) / 60000)}m left`;
  const canMarkPaid =
    claim?.status === "approved" &&
    priorPaidAmount < approvedCap &&
    payoutLimit > 0;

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
              Claim review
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
                {["held", "under_review"].includes(claim.status) && claim.reviewDueAt && (
                  <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                    <span className="font-semibold">{reviewSlaLabel}</span>
                    <span className="ml-2">Due {formatDateTime(claim.reviewDueAt)}</span>
                  </div>
                )}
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

              {/* Rider Payout Destination for Manual Transfer */}
              <div className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Rider Payout Destination (Manual Transfer)
                  </h3>
                  {rider?.preferredPayoutMethod && (
                    <span className="rounded-md bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                      Prefers {rider.preferredPayoutMethod}
                    </span>
                  )}
                </div>

                {!rider ? (
                  <p className="text-xs text-zinc-500">Rider details unavailable.</p>
                ) : !rider.upiId && !bankReady ? (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      Rider has not saved a UPI ID or bank account yet. Contact{" "}
                      <strong>{rider.phone || rider.email || rider.name}</strong> before transferring manually.
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2.5 text-xs">
                    {rider.upiId && (
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-zinc-50 px-3 py-2.5 dark:bg-[#0b0c0e]">
                        <div className="flex items-center gap-2 min-w-0">
                          <Smartphone className="h-3.5 w-3.5 shrink-0 text-[#c2410c] dark:text-[#fb923c]" />
                          <div className="min-w-0">
                            <p className="text-[10px] uppercase tracking-wider text-zinc-500">UPI ID</p>
                            <p className="truncate font-mono font-semibold text-zinc-950 dark:text-white">
                              {rider.upiId}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(rider.upiId, "UPI ID")}
                          className="btn-secondary shrink-0 px-2.5 py-1 text-[11px]"
                        >
                          <Copy className="h-3 w-3" />
                          Copy
                        </button>
                      </div>
                    )}

                    {bankReady && (
                      <div className="rounded-lg bg-zinc-50 p-3 space-y-1.5 dark:bg-[#0b0c0e]">
                        <div className="flex items-center gap-2 text-zinc-900 dark:text-white font-semibold">
                          <Building2 className="h-3.5 w-3.5 text-[#c2410c] dark:text-[#fb923c]" />
                          {rider.bankDetails.bankName} — {rider.bankDetails.accountHolderName}
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-zinc-700 dark:text-zinc-300">
                            A/C: <strong>{rider.bankDetails.accountNumber}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => copyText(rider.bankDetails.accountNumber, "Account number")}
                            className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                          >
                            <Copy className="h-2.5 w-2.5" />
                            Copy A/C
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-zinc-700 dark:text-zinc-300">
                            IFSC: <strong>{rider.bankDetails.ifscCode}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => copyText(rider.bankDetails.ifscCode, "IFSC code")}
                            className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                          >
                            <Copy className="h-2.5 w-2.5" />
                            Copy IFSC
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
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

                <div className="mt-4 grid gap-4 sm:grid-cols-[150px_1fr]">
                  <div className="flex min-h-36 flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#09090b]">
                    <svg viewBox="0 0 120 120" className="h-24 w-24 -rotate-90" aria-label={`Fraud score ${claim.fraudRiskScore || 0} out of 100`}>
                      <circle cx="60" cy="60" r="48" fill="none" stroke="#27272a" strokeWidth="9" />
                      <circle
                        cx="60"
                        cy="60"
                        r="48"
                        fill="none"
                        stroke={(claim.fraudRiskScore || 0)>=61?"#EF4444":(claim.fraudRiskScore||0)>=31?"#F59E0B":"#10B981"}
                        strokeWidth="9"
                        strokeLinecap="round"
                        strokeDasharray={`${Math.min(301.6,301.6*(claim.fraudRiskScore||0)/100)} 301.6`}
                      />
                    </svg>
                    <p className="-mt-16 mb-8 font-mono text-2xl font-bold text-white">{claim.fraudRiskScore || 0}</p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-[#09090b] p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Fraud ring graph</p>
                    <svg viewBox="0 0 320 150" className="mt-1 h-36 w-full" role="img" aria-label="Shared identity fraud ring graph">
                      <line x1="160" y1="75" x2="58" y2="38" stroke="#52525b" strokeWidth="2" />
                      <line x1="160" y1="75" x2="262" y2="38" stroke="#52525b" strokeWidth="2" />
                      <line x1="160" y1="75" x2="78" y2="118" stroke="#52525b" strokeWidth="2" />
                      <line x1="160" y1="75" x2="242" y2="118" stroke="#52525b" strokeWidth="2" />
                      <circle cx="160" cy="75" r="24" fill="#18181b" stroke="#6366F1" strokeWidth="3" />
                      <circle cx="58" cy="38" r="12" fill="#18181b" stroke="#EF4444" strokeWidth="2" />
                      <circle cx="262" cy="38" r="12" fill="#18181b" stroke="#EF4444" strokeWidth="2" />
                      <circle cx="78" cy="118" r="12" fill="#18181b" stroke="#F59E0B" strokeWidth="2" />
                      <circle cx="242" cy="118" r="12" fill="#18181b" stroke="#F59E0B" strokeWidth="2" />
                      <text x="160" y="79" fill="#FAFAFA" fontSize="10" textAnchor="middle" fontFamily="JetBrains Mono">CLAIM</text>
                    </svg>
                  </div>
                </div>

                {(claim.riskBreakdown || []).length > 0 && (
                  <div className="mt-4 space-y-2">
                    {claim.riskBreakdown.map((rule,index)=>(
                      <div key={`${rule.ruleName}-${index}`} className="rounded-xl border border-white/8 bg-white/[0.025] px-3 py-2.5">
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-mono text-[11px] font-semibold text-zinc-200">{rule.ruleName}</span>
                          <span className="font-mono text-xs font-bold text-rose-400">+{rule.weight}</span>
                        </div>
                        <p className="mt-1 text-xs leading-5 text-zinc-500">{rule.explanation}</p>
                      </div>
                    ))}
                  </div>
                )}

                {layerScores && (
                  <div className="mt-4 grid gap-2.5 sm:grid-cols-4">
                    {[
                      { label: "GPS Integrity", value: layerScores.gps || 0, max: 35 },
                      { label: "Behavioral", value: layerScores.behavioral || 0, max: 35 },
                      { label: "Network Velocity", value: layerScores.network || 0, max: 30 },
                      { label: "Cross-check", value: layerScores.crossCheck || 0, max: 30 }
                    ].map((layer) => (
                      <div
                        key={layer.label}
                        className="rounded-lg bg-zinc-50 p-2.5 dark:bg-[#0b0c0e]"
                      >
                        <div className="flex items-center justify-between text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                          <span>{layer.label}</span>
                          <span className="tabular-nums font-mono font-bold text-zinc-950 dark:text-white">
                            {layer.value}/{layer.max}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                          <div
                            className={`h-full rounded-full ${
                              layer.value >= layer.max * 0.6
                                ? "bg-rose-500"
                                : layer.value > 0
                                  ? "bg-[#ea580c]"
                                  : "bg-emerald-500"
                            }`}
                            style={{ width: `${Math.min(100, (layer.value / layer.max) * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {fraudSignals.length > 0 && (
                  <div className="mt-3 space-y-1.5 border-t border-zinc-100 pt-3 dark:border-zinc-800">
                    {fraudSignals.map((sig, idx) => (
                      <div
                        key={`${sig.code}-${idx}`}
                        className="flex items-start justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                            {sig.code}
                          </span>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            {sig.detail}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                            sig.severity === "high"
                              ? "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                              : sig.severity === "medium"
                                ? "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                                : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                          }`}
                        >
                          +{sig.points} pts
                        </span>
                      </div>
                    ))}
                  </div>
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

              {/* Fund Approval & Manual Payout Status */}
              <div className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Approval &amp; Manual Payout Status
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
                  {claim.payoutBreakdown?.paidAmount > 0 &&
                    claim.payoutBreakdown.paidAmount < claim.claimAmount && (
                      <p>
                        Paid so far:{" "}
                        <strong className="tabular-nums text-zinc-950 dark:text-white">
                          ₹{claim.payoutBreakdown.paidAmount} / ₹{claim.claimAmount}
                        </strong>
                      </p>
                    )}
                    {claim.status === "approved" &&
                        moderateRisk &&
                        priorPaidAmount > 0 &&
                        !pendingReleased && (
                          <p className="text-xs text-amber-700 dark:text-amber-300">
                            Remaining 30% unlocks {formatDateTime(releaseAt)}.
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
                  {claim.status === "paid" && (
                    <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
                      <p className="font-semibold">
                        Paid manually · ₹{claim.payoutBreakdown?.paidAmount || claim.fundApproval?.approvedAmount || claim.claimAmount}
                        {latestPayout?.mode ? ` via ${latestPayout.mode}` : ""}
                      </p>
                      {claim.utr && <p className="mt-1 font-mono">UTR / Ref: {claim.utr}</p>}
                      {latestPayout?.paidByName && (
                        <p className="mt-0.5">Recorded by: {latestPayout.paidByName}</p>
                      )}
                      {claim.payoutSentAt && (
                        <p className="mt-0.5">Paid at: {formatDateTime(claim.payoutSentAt)}</p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Manual Payout Recording Form (only after Admin Approval) */}
              {canMarkPaid && (
                <form
                  onSubmit={handleMarkPaid}
                  className="rounded-xl border border-orange-200 bg-orange-50/70 p-4 space-y-3 dark:border-orange-500/30 dark:bg-[#ea580c]/10"
                >
                  <div className="flex items-center gap-2">
                    <Banknote className="h-4 w-4 text-[#c2410c] dark:text-[#fb923c]" />
                    <h3 className="text-sm font-bold text-zinc-950 dark:text-white">
                      Record Manual Payout
                    </h3>
                  </div>
                  <p className="text-xs text-zinc-700 dark:text-zinc-300">
                    Transfer the amount shown to the rider, then record its UTR. Moderate-risk claims release the remaining 30% after 24 hours.
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                        Amount Paid (₹1 – ₹{payoutLimit})
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={payoutLimit}
                        value={paidAmount}
                        onChange={(e) => setPaidAmount(e.target.value)}
                        className="input-premium tabular-nums py-2"
                        required
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                        Transfer Mode
                      </label>
                      <select
                        value={payoutMode}
                        onChange={(e) => setPayoutMode(e.target.value)}
                        className="input-premium py-2"
                      >
                        <option value="UPI">UPI</option>
                        <option value="IMPS">IMPS</option>
                        <option value="NEFT">NEFT</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      UTR / Transaction Reference (required)
                    </label>
                    <input
                      type="text"
                      value={utr}
                      onChange={(e) => setUtr(e.target.value)}
                      placeholder="e.g. 436512345678 / UPI Ref ID"
                      className="input-premium font-mono py-2"
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      Payment Note (optional)
                    </label>
                    <input
                      type="text"
                      value={payoutNote}
                      onChange={(e) => setPayoutNote(e.target.value)}
                      placeholder="e.g. Sent via PhonePe / HDFC netbanking"
                      className="input-premium py-2"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn-emerald w-full py-2.5 text-xs"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {submitting ? "Recording payout..." : "Record Manual Payout"}
                  </button>
                </form>
              )}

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
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    Approving queues this claim for manual payment — no money is transferred automatically.
                  </p>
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
                        Approve for Manual Pay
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
