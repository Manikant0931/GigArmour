const mongoose = require("mongoose");
const payoutService = require("../services/payoutService");
const Payout = require("../models/Payout");
const Claim = require("../models/Claim");
const User = require("../models/User");
const { logAdminAction } = require("../services/auditLogService");

const hasCompleteBankDetails = (bank) =>
  Boolean(
    bank?.accountHolderName &&
      bank?.bankName &&
      bank?.accountNumber &&
      bank?.ifscCode
  );

const maskAccountNumber = (acct) => {
  if (!acct) return null;
  const s = String(acct);
  if (s.length <= 4) return s;
  return `••••${s.slice(-4)}`;
};

const payoutController = {
  updateUpiDetails: async (req, res) => {
    try {
      const rawUpi = typeof req.body?.upiId === "string" ? req.body.upiId.trim() : "";
      const rawBank = req.body?.bankDetails;
      const requestedMethod = req.body?.preferredPayoutMethod;

      let updatedUpi = req.user.upiId || null;
      if (req.body?.upiId !== undefined) {
        if (rawUpi === "") {
          updatedUpi = null;
        } else if (!/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(rawUpi)) {
          return res.status(400).json({ message: "Enter a valid UPI ID (e.g. name@upi)" });
        } else {
          updatedUpi = rawUpi;
        }
      }

      let updatedBank = req.user.bankDetails?.toObject?.() || req.user.bankDetails || {};
      if (rawBank && typeof rawBank === "object") {
        const accountHolderName = String(rawBank.accountHolderName || "").trim();
        const bankName = String(rawBank.bankName || "").trim();
        const accountNumber = String(rawBank.accountNumber || "").replace(/\s+/g, "");
        const ifscCode = String(rawBank.ifscCode || "").trim().toUpperCase();

        if (!accountHolderName || !bankName || !accountNumber || !ifscCode) {
          return res.status(400).json({
            message: "Account holder name, bank name, account number, and IFSC code are all required"
          });
        }
        if (!/^\d{9,18}$/.test(accountNumber)) {
          return res.status(400).json({
            message: "Account number must be 9 to 18 digits"
          });
        }
        if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifscCode)) {
          return res.status(400).json({
            message: "Enter a valid 11-character IFSC code (e.g. HDFC0001234)"
          });
        }

        updatedBank = {
          accountHolderName,
          bankName,
          accountNumber,
          ifscCode
        };
      }

      const bankReady = hasCompleteBankDetails(updatedBank);
      if (!updatedUpi && !bankReady) {
        return res.status(400).json({
          message: "Provide either a valid UPI ID or complete bank account details"
        });
      }

      let preferredPayoutMethod = req.user.preferredPayoutMethod || "upi";
      if (requestedMethod === "bank" || requestedMethod === "upi") {
        preferredPayoutMethod = requestedMethod;
      } else if (bankReady && !updatedUpi) {
        preferredPayoutMethod = "bank";
      } else if (updatedUpi && !bankReady) {
        preferredPayoutMethod = "upi";
      }

      req.user.upiId = updatedUpi;
      req.user.bankDetails = updatedBank;
      req.user.preferredPayoutMethod = preferredPayoutMethod;
      await req.user.save();

      const approvedAwaitingClaims = await Claim.find({
        userId: req.user._id,
        status: "approved",
        paymentStatus: "awaiting_upi",
        "fundApproval.status": "approved",
        "fundApproval.approvedAmount": { $gt: 0 }
      });
      const released = [];
      for (const claim of approvedAwaitingClaims) {
        try {
          await payoutService.processClaimPayout(claim, {
            amount: claim.fundApproval.approvedAmount,
            tranche: "full",
            initiatedBy: req.user._id
          });
          released.push(claim._id);
        } catch (error) {
          if (error.code !== "AWAITING_UPI") {
            console.error("[PayoutController] Approved payout release failed:", error.message);
          }
        }
      }
      return res.status(200).json({
        message:
          preferredPayoutMethod === "bank"
            ? "Bank payout details saved"
            : "UPI payout details saved",
        upiId: updatedUpi,
        bankDetails: bankReady
          ? {
              accountHolderName: updatedBank.accountHolderName,
              bankName: updatedBank.bankName,
              accountNumber: updatedBank.accountNumber,
              accountNumberMasked: maskAccountNumber(updatedBank.accountNumber),
              ifscCode: updatedBank.ifscCode
            }
          : null,
        preferredPayoutMethod,
        releasedClaimIds: released
      });
    } catch (error) {
      console.error("[PayoutController] Save payout details error:", error.message);
      return res.status(500).json({ message: "Unable to save payout details" });
    }
  },
  /* -------- Admin: manual payout process -------- */
  processPayout: async (req, res) => {
    try {
      if (req.user.role !== "admin") {
        return res.status(403).json({ message: "Forbidden" });
      }

      const { claimId } = req.params;

      if (!mongoose.Types.ObjectId.isValid(claimId)) {
        return res.status(400).json({ message: "Invalid claim ID" });
      }

      const claim = await Claim.findById(claimId);
      if (!claim) {
        return res.status(404).json({ message: "Claim not found" });
      }

      const previousState = {
        paymentStatus: claim.paymentStatus,
        razorpayPayoutId: claim.razorpayPayoutId,
        payoutSentAt: claim.payoutSentAt
      };

      const payout = await payoutService.processClaimPayout(claimId);

      await logAdminAction({
        req,
        action: "PAYOUT_MANUAL_PROCESS",
        targetType: "payout",
        targetId: claimId.toString(),
        previousState,
        newState: {
          paymentStatus: claim.paymentStatus,
          razorpayPayoutId: claim.razorpayPayoutId,
          payoutSentAt: claim.payoutSentAt,
          payoutId: payout?.id || null
        },
        note: `Manual payout processed for claim ${claimId}`,
        metadata: { claimId, payoutResult: payout }
      });

      return res.status(200).json({ payout });
    } catch (error) {
      return res.status(500).json({ message: "Payout processing failed" });
    }
  },

  /* -------- Admin: retry a failed payout -------- */
  retryPayout: async (req, res) => {
    try {
      if (req.user.role !== "admin") {
        return res.status(403).json({ message: "Forbidden" });
      }

      const { payoutId } = req.params;

      if (!mongoose.Types.ObjectId.isValid(payoutId)) {
        return res.status(400).json({ message: "Invalid payout ID" });
      }

      const payout = await Payout.findById(payoutId);
      if (!payout) {
        return res.status(404).json({ message: "Payout record not found" });
      }

      if (payout.status !== "failed") {
        return res.status(409).json({
          message: `Cannot retry payout in '${payout.status}' status`,
          code: "PAYOUT_NOT_FAILED"
        });
      }

      const claim = await Claim.findById(payout.claimId);
      if (!claim) {
        return res.status(404).json({ message: "Associated claim not found" });
      }

      const previousState = {
        payoutStatus: payout.status,
        attemptCount: payout.attemptCount,
        failureReason: payout.failureReason
      };

      // Increment attempt count and clear failure reason before retry
      payout.attemptCount = (payout.attemptCount || 0) + 1;
      payout.failureReason = undefined;
      payout.status = "pending";
      await payout.save();

      const result = await payoutService.processClaimPayout(claim._id.toString());

      const newState = {
        payoutStatus: payout.status,
        attemptCount: payout.attemptCount,
        failureReason: payout.failureReason,
        payoutResult: result
      };

      await logAdminAction({
        req,
        action: "PAYOUT_RETRY",
        targetType: "payout",
        targetId: payoutId.toString(),
        previousState,
        newState,
        note: `Retry payout attempt ${payout.attemptCount} for claim ${claim._id}`,
        metadata: { payoutId, claimId: claim._id.toString(), attemptCount: payout.attemptCount }
      });

      return res.status(200).json({
        message: `Payout retry attempt ${payout.attemptCount} initiated`,
        payout: result
      });
    } catch (error) {
      // Mark the payout as failed if retry errors out
      try {
        if (mongoose.Types.ObjectId.isValid(req.params.payoutId)) {
          await Payout.findByIdAndUpdate(req.params.payoutId, {
            status: "failed",
            failureReason: error.message,
            attemptCount: (await Payout.findById(req.params.payoutId))?.attemptCount || 0
          });
        }
      } catch {
        // Ignore secondary errors
      }
      console.error("[PayoutController] Retry error:", error.message);
      return res.status(500).json({ message: "Payout retry failed" });
    }
  },

  /* -------- Admin: list users for role management -------- */
  listUsers: async (req, res) => {
    try {
      if (req.user.role !== "admin") {
        return res.status(403).json({ message: "Forbidden" });
      }

      const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
      const filter = search
        ? {
            $or: [
              { name: { $regex: search, $options: "i" } },
              { email: { $regex: search, $options: "i" } },
              { city: { $regex: search, $options: "i" } }
            ]
          }
        : {};

      const users = await User.find(filter)
        .select("name email phone city pincode platform role isOnboarded upiId bankDetails preferredPayoutMethod avatarUrl createdAt averageDailyDeliveries workHoursPerDay")
        .sort({ createdAt: -1 })
        .limit(100)
        .lean();

      const sanitizedUsers = users.map((u) => ({
        ...u,
        bankDetails: hasCompleteBankDetails(u.bankDetails)
          ? {
              accountHolderName: u.bankDetails.accountHolderName,
              bankName: u.bankDetails.bankName,
              accountNumberMasked: maskAccountNumber(u.bankDetails.accountNumber),
              ifscCode: u.bankDetails.ifscCode
            }
          : null
      }));

      return res.status(200).json({ users: sanitizedUsers });
    } catch (error) {
      console.error("[PayoutController] List users error:", error.message);
      return res.status(500).json({ message: "Unable to fetch users" });
    }
  },

  /* -------- Admin: update user role -------- */
  updateUserRole: async (req, res) => {
    try {
      if (req.user.role !== "admin") {
        return res.status(403).json({ message: "Forbidden" });
      }

      const { userId } = req.params;

      if (!mongoose.Types.ObjectId.isValid(userId)) {
        return res.status(400).json({ message: "Invalid user ID" });
      }

      const { role } = req.body;

      if (!role || !["rider", "admin"].includes(role)) {
        return res.status(400).json({
          message: "Valid role (rider or admin) is required"
        });
      }

      const user = await User.findById(userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      const previousRole = user.role;
      if (previousRole === role) {
        return res.status(409).json({
          message: `User already has role '${role}'`,
          code: "ROLE_UNCHANGED"
        });
      }

      if (previousRole === "admin" && role === "rider") {
        const adminCount = await User.countDocuments({ role: "admin" });
        if (adminCount <= 1) {
          return res.status(400).json({
            message: "Cannot remove the last remaining administrator"
          });
        }
      }

      user.role = role;
      await user.save();

      await logAdminAction({
        req,
        action: "USER_ROLE_UPDATED",
        targetType: "user",
        targetId: userId.toString(),
        previousState: { role: previousRole },
        newState: { role },
        note: `Updated user ${user.email} role from ${previousRole} to ${role}`,
        metadata: { userId, previousRole, newRole: role }
      });

      return res.status(200).json({
        message: `User role updated to ${role}`,
        user: {
          _id: user._id,
          name: user.name,
          email: user.email,
          role: user.role
        }
      });
    } catch (error) {
      console.error("[PayoutController] Role update error:", error.message);
      return res.status(500).json({ message: "Unable to update user role" });
    }
  }
};

module.exports = payoutController;
