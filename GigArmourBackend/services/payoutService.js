const Razorpay = require("razorpay");
const crypto = require("crypto");

const Claim = require("../models/Claim");
const Payout = require("../models/Payout");

let razorpay = null;
let razorpayKeySig = null;

const initializeRazorpay = () => {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) return null;
  const sig = `${keyId}:${keySecret}`;
  if (!razorpay || razorpayKeySig !== sig) {
    razorpay = new Razorpay({
      key_id: keyId,
      key_secret: keySecret
    });
    razorpayKeySig = sig;
  }
  return razorpay;
};

const authorizationError = () => {
  const error = new Error("Payout requires approved fund authorization");
  error.statusCode = 403;
  error.code = "FUND_APPROVAL_REQUIRED";
  return error;
};

const verifyRazorpayWebhook = (rawBody, signature) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  if (!/^[a-f0-9]+$/i.test(signature) || signature.length !== expected.length) return false;
  return crypto.timingSafeEqual(
    Buffer.from(expected, "hex"),
    Buffer.from(signature, "hex")
  );
};

const processClaimPayout = async (claimOrId, options = {}) => {
  const claim = typeof claimOrId === "object"
    ? await Claim.findById(claimOrId._id).populate("userId")
    : await Claim.findById(claimOrId).populate("userId");

  if (!claim) throw new Error("Claim not found");

  if (claim.fundApproval?.status !== "approved" || !(claim.fundApproval.approvedAmount > 0)) {
    throw authorizationError();
  }

  const approvedCap = Math.min(
    Number(claim.fundApproval.approvedAmount),
    Number(claim.claimAmount)
  );
  const requestedAmount = Number(options.amount ?? approvedCap);
  if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) {
    throw new Error("Invalid payout amount");
  }
  const payoutAmount = Math.floor(Math.min(requestedAmount, approvedCap));
  if (payoutAmount <= 0) throw new Error("Invalid payout amount");

  if (!claim.userId) throw new Error("Claim user not found");

  const upiId = claim.userId.upiId;
  const bank = claim.userId.bankDetails;
  const hasBank = Boolean(
    bank?.accountHolderName &&
      bank?.bankName &&
      bank?.accountNumber &&
      bank?.ifscCode
  );
  const preferBank =
    claim.userId.preferredPayoutMethod === "bank" ? hasBank : !upiId && hasBank;

  if (!upiId && !hasBank) {
    claim.paymentStatus = "awaiting_upi";
    await claim.save();
    const error = new Error("Rider UPI or bank account details are required");
    error.statusCode = 409;
    error.code = "AWAITING_UPI";
    throw error;
  }

  const payoutMode = preferBank ? "IMPS" : "UPI";
  const maskedBank = hasBank
    ? `${bank.bankName} ••••${String(bank.accountNumber).slice(-4)} (${bank.ifscCode})`
    : null;
  const destinationSummary = preferBank ? maskedBank : upiId;

  if (!process.env.RAZORPAY_ACCOUNT_NUMBER) {
    throw new Error("RAZORPAY_ACCOUNT_NUMBER is missing");
  }

  const idempotencyKey =
    options.idempotencyKey ||
    `claim:${claim._id}:fund:${claim.fundApproval.approvedAmount}:amount:${payoutAmount}`;

  const existingPayout = await Payout.findOne({ idempotencyKey });
  if (existingPayout?.razorpayPayoutId) {
    return { id: existingPayout.razorpayPayoutId, idempotent: true };
  }

  const razorpayInstance = initializeRazorpay();
  if (!razorpayInstance) {
    throw new Error("Razorpay is not configured");
  }

  claim.paymentStatus = "queued";
  await claim.save();

  const payoutRecord = await Payout.create({
    claimId: claim._id,
    userId: claim.userId._id,
    tranche: options.tranche === "manual_retry" ? "manual_retry" : "full",
    amount: payoutAmount,
    currency: "INR",
    mode: payoutMode,
    destinationSummary,
    status: "pending",
    idempotencyKey,
    attemptCount: 1
  });

  try {
    const contact = await razorpayInstance.contacts.create({
      name: claim.userId.name,
      contact: claim.userId.phone,
      type: "customer",
      reference_id: `user_${claim.userId._id}`
    });
    const fundAccountPayload = preferBank
      ? {
          contact_id: contact.id,
          account_type: "bank_account",
          bank_account: {
            name: bank.accountHolderName,
            ifsc: bank.ifscCode,
            account_number: bank.accountNumber
          }
        }
      : {
          contact_id: contact.id,
          account_type: "vpa",
          vpa: { address: upiId }
        };
    const fundAccount = await razorpayInstance.fundAccount.create(fundAccountPayload);
    const payout = await razorpayInstance.payouts.create({
      account_number: process.env.RAZORPAY_ACCOUNT_NUMBER,
      fund_account_id: fundAccount.id,
      amount: payoutAmount * 100,
      currency: "INR",
      mode: payoutMode,
      purpose: "payout",
      reference_id: idempotencyKey
    });

    claim.razorpayPayoutId = payout.id;
    claim.payoutSentAt = new Date();
    claim.paymentStatus = "processing";
    await claim.save();

    payoutRecord.status = "pending";
    payoutRecord.razorpayPayoutId = payout.id;
    await payoutRecord.save();

    return payout;
  } catch (error) {
    payoutRecord.status = "failed";
    payoutRecord.failureReason = error.message;
    await payoutRecord.save();
    claim.paymentStatus = "failed";
    await claim.save();
    throw error;
  }
};

module.exports = {
  processClaimPayout,
  verifyRazorpayWebhook
};
