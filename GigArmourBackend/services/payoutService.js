const Claim = require("../models/Claim");
const Payout = require("../models/Payout");

const hasCompleteBank = (bank) =>
  Boolean(
    bank?.accountHolderName &&
      bank?.bankName &&
      bank?.accountNumber &&
      bank?.ifscCode
  );

const maskAccount = (acct) => {
  if (!acct) return "";
  const s = String(acct);
  if (s.length <= 4) return s;
  return `••••${s.slice(-4)}`;
};

const getDestinationSummary = (user, mode) => {
  const bank = user?.bankDetails;
  const bankReady = hasCompleteBank(bank);
  const upiId = user?.upiId || null;

  if (mode === "UPI" && upiId) {
    return upiId;
  }
  if (bankReady && ["IMPS", "NEFT"].includes(mode)) {
    return `${bank.bankName} ${maskAccount(bank.accountNumber)} (${bank.ifscCode})`;
  }
  if (upiId) {
    return upiId;
  }
  if (bankReady) {
    return `${bank.bankName} ${maskAccount(bank.accountNumber)} (${bank.ifscCode})`;
  }
  return "Manual transfer (no saved account)";
};

const getManualPayoutLimit = (claim, now = new Date()) => {
  const approvedCap = Math.min(
    Number(claim.fundApproval?.approvedAmount || claim.claimAmount),
    Number(claim.claimAmount)
  );
  const priorPaidAmount = Number(claim.payoutBreakdown?.paidAmount || 0);
  const remainingAmount = Math.max(0, approvedCap - priorPaidAmount);
  const isModerateRisk = claim.fraudRiskScore >= 31 && claim.fraudRiskScore <= 60;
  const instantAmount = isModerateRisk
    ? Number(claim.payoutBreakdown?.instantAmount || Math.round(claim.claimAmount * 0.7))
    : approvedCap;
  const releaseAt = claim.payoutBreakdown?.pendingReleaseAt;
  const released = !isModerateRisk || !releaseAt || new Date(releaseAt) <= now;
  const provisionalLimit = Math.max(0, instantAmount - priorPaidAmount);

  return {
    approvedCap,
    priorPaidAmount,
    isModerateRisk,
    payableNow: Math.min(remainingAmount, released ? remainingAmount : provisionalLimit)
  };
};

/**
 * Records a manual payout performed outside the app by an administrator.
 * No automatic RazorpayX / bank transfers are ever initiated.
 */
const recordManualPayout = async (claimOrId, { amount, mode, utr, note, adminUser }) => {
  const claim =
    typeof claimOrId === "object"
      ? await Claim.findById(claimOrId._id).populate("userId")
      : await Claim.findById(claimOrId).populate("userId");

  if (!claim) {
    const error = new Error("Claim not found");
    error.statusCode = 404;
    throw error;
  }

  const cleanUtr = String(utr || "").trim();
  if (cleanUtr.length < 4) {
    const error = new Error("Enter the manual transfer UTR / transaction reference (min 4 chars)");
    error.statusCode = 400;
    throw error;
  }

  const normalizedMode = ["UPI", "IMPS", "NEFT"].includes(String(mode || "").toUpperCase())
    ? String(mode).toUpperCase()
    : "UPI";

  const cleanNote = String(note || "").trim();
  const idempotencyKey = `manual:${claim._id}:${cleanUtr}`;
  const existing = await Payout.findOne({ idempotencyKey });
  if (existing) {
    return { claim, payout: existing, idempotent: true };
  }

  if (claim.status !== "approved" || claim.fundApproval?.status !== "approved") {
    const error = new Error("Approve the claim before recording a manual payout");
    error.statusCode = 409;
    error.code = "FUND_APPROVAL_REQUIRED";
    throw error;
  }

  const { approvedCap, priorPaidAmount, isModerateRisk, payableNow } =
    getManualPayoutLimit(claim);
  const payoutAmount = Math.round(Number(amount ?? payableNow));
  if (!Number.isFinite(payoutAmount) || payoutAmount < 1 || payoutAmount > payableNow) {
    const error = new Error(`Paid amount must be between ₹1 and ₹${payableNow} at this stage`);
    error.statusCode = 400;
    throw error;
  }

  const destinationSummary = getDestinationSummary(claim.userId, normalizedMode);
  const now = new Date();

  const payout = await Payout.create({
    claimId: claim._id,
    userId: claim.userId._id,
    tranche: "manual_admin",
    amount: payoutAmount,
    currency: "INR",
    mode: normalizedMode,
    destinationSummary,
    paidBy: adminUser?._id || null,
    paidByName: adminUser?.name || adminUser?.email || "Admin",
    note: cleanNote,
    status: "processed",
    idempotencyKey,
    utr: cleanUtr,
    attemptCount: 1,
    processedAt: now
  });

  const totalPaidAmount = priorPaidAmount + payoutAmount;
  const isFullyPaid = totalPaidAmount >= approvedCap;
  claim.status = isFullyPaid ? "paid" : "approved";
  claim.paymentStatus = isFullyPaid ? "processed" : "awaiting_manual_payout";
  claim.utr = cleanUtr;
  claim.payoutSentAt = now;
  claim.payoutBreakdown = {
    ...(claim.payoutBreakdown?.toObject?.() || claim.payoutBreakdown || {}),
    totalAmount: claim.claimAmount,
    paidAmount: totalPaidAmount,
    ...(isModerateRisk
      ? { pendingAmount: Math.max(0, claim.claimAmount - totalPaidAmount) }
      : {})
  };
  claim.statusHistory = claim.statusHistory || [];
  claim.statusHistory.push({
    status: claim.status,
    actorRole: "admin",
    actorId: adminUser?._id || null,
    title: isFullyPaid ? "Paid manually by admin" : "Provisional payout tranche recorded",
    note: `₹${payoutAmount} via ${normalizedMode} · Ref/UTR: ${cleanUtr}${cleanNote ? ` · ${cleanNote}` : ""}`,
    timestamp: now
  });

  await claim.save();

  return { claim, payout, idempotent: false };
};

module.exports = {
  recordManualPayout,
  getDestinationSummary,
  hasCompleteBank,
  getManualPayoutLimit
};
