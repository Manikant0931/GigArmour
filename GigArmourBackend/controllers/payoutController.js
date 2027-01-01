const mongoose = require("mongoose");
const payoutService = require("../services/payoutService");
const Claim = require("../models/Claim");
const { logAdminAction } = require("../services/auditLogService");

const payoutController = {
  /* -------- Rider: save UPI / bank details for manual admin transfer -------- */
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

      // Update any previously approved claims flagged as awaiting_upi so admin sees them ready to pay manually
      const updateResult = await Claim.updateMany(
        {
          userId: req.user._id,
          status: "approved",
          paymentStatus: "awaiting_upi"
        },
        { $set: { paymentStatus: "awaiting_manual_payout" } }
      );

      const pendingManualCount = await Claim.countDocuments({
        userId: req.user._id,
        status: "approved"
      });

      return res.status(200).json({
        message:
          preferredPayoutMethod === "bank"
            ? "Bank payout details saved for manual admin transfer"
            : "UPI payout details saved for manual admin transfer",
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
        updatedClaimsCount: updateResult.modifiedCount || 0,
        pendingManualCount
      });
    } catch (error) {
      console.error("[PayoutController] Save payout details error:", error.message);
      return res.status(500).json({ message: "Unable to save payout details" });
    }
  },

  /* -------- Admin: record a manual payout & mark claim as Paid -------- */
  markClaimPaid: async (req, res) => {
    try {
      if (req.user.role !== "admin") {
        return res.status(403).json({ message: "Forbidden" });
      }

      const { claimId } = req.params;
      if (!mongoose.Types.ObjectId.isValid(claimId)) {
        return res.status(400).json({ message: "Invalid claim ID" });
      }

      const { amount, mode, utr, note } = req.body || {};

      const existingClaim = await Claim.findById(claimId).lean();
      if (!existingClaim) {
        return res.status(404).json({ message: "Claim not found" });
      }

      const previousState = {
        status: existingClaim.status,
        paymentStatus: existingClaim.paymentStatus,
        utr: existingClaim.utr || null
      };

      const { claim, payout, idempotent } = await payoutService.recordManualPayout(claimId, {
        amount,
        mode,
        utr,
        note,
        adminUser: req.user
      });

      if (!idempotent) {
        await logAdminAction({
          req,
          action: "PAYOUT_MANUAL_PROCESS",
          targetType: "payout",
          targetId: claimId.toString(),
          previousState,
          newState: {
            status: claim.status,
            paymentStatus: claim.paymentStatus,
            paidAmount: payout.amount,
            mode: payout.mode,
            utr: payout.utr,
            destinationSummary: payout.destinationSummary
          },
          note: note || `Manual ${payout.mode} payout of ₹${payout.amount} recorded (UTR: ${payout.utr})`,
          metadata: {
            claimId,
            payoutId: payout._id,
            amount: payout.amount,
            mode: payout.mode,
            utr: payout.utr
          }
        });
      }

      return res.status(200).json({
        message: idempotent
          ? "Manual payout already recorded for this reference"
          : claim.status === "paid"
            ? `Manual payout of ₹${payout.amount} recorded; claim fully paid`
            : `Manual payout tranche of ₹${payout.amount} recorded`,
        claim,
        payout
      });
    } catch (error) {
      const status = error.statusCode || 500;
      console.error("[PayoutController] Manual payout error:", error.message);
      return res.status(status).json({
        message: status >= 500 ? "Unable to record manual payout" : error.message,
        ...(error.code ? { code: error.code } : {})
      });
    }
  },

};

module.exports = payoutController;
