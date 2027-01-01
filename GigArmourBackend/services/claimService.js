const mongoose = require("mongoose");
const User = require("../models/User");

const ALLOWED_TRANSITIONS = {
  triggered: ["scored"],
  scored: ["pending_approval", "under_review", "provisional", "held", "approved"],
  pending_approval: ["under_review", "approved", "rejected", "held"],
  under_review: ["approved", "rejected", "pending_approval"],
  approved: ["paid"],
  provisional: ["under_review", "approved", "rejected"],
  held: ["under_review", "approved", "rejected"],
  rejected: ["under_review"],
  paid: []
};

const isValidTransition = (from, to) =>
  Boolean(ALLOWED_TRANSITIONS[from]?.includes(to));

const appendStatusHistory = (claim, status, actorRole, actorId, title, note) => {
  claim.statusHistory = claim.statusHistory || [];
  claim.statusHistory.push({
    status,
    actorRole,
    actorId,
    title,
    note,
    timestamp: new Date()
  });
};

const riskBandToScoreFilter = (band) => {
  switch (band) {
    case "low":
      return { $gte: 0, $lte: 30 };
    case "medium":
      return { $gte: 31, $lte: 60 };
    case "high":
      return { $gte: 61, $lte: 100 };
    default:
      return null;
  }
};

const buildAdminClaimQuery = async ({
  status,
  triggerType,
  city,
  riskBand,
  paymentStatus,
  appealedOnly,
  search
}) => {
  const filters = {};

  if (status !== "all") filters.status = status;
  if (triggerType !== "all") filters.triggerType = triggerType;

  if (city) {
    const escapedCity = city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const cityUsers = await User.find({
      city: { $regex: new RegExp(escapedCity, "i") }
    })
      .select("_id")
      .lean();
    filters.userId = { $in: cityUsers.map((user) => user._id) };
  }

  const scoreFilter = riskBandToScoreFilter(riskBand);
  if (scoreFilter) filters.fraudRiskScore = scoreFilter;
  if (paymentStatus !== "all") filters.paymentStatus = paymentStatus;
  if (appealedOnly === "true") filters["appeal.isAppealed"] = true;

  if (search) {
    const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const rx = new RegExp(escapedSearch, "i");
    const matchingUsers = await User.find({
      $or: [
        { name: rx },
        { email: rx },
        { city: rx },
        { platform: rx },
        { phone: rx }
      ]
    })
      .select("_id")
      .lean();
    const searchConditions = [];
    if (mongoose.Types.ObjectId.isValid(search)) {
      searchConditions.push({ _id: new mongoose.Types.ObjectId(search) });
    }
    if (matchingUsers.length > 0) {
      searchConditions.push({
        userId: { $in: matchingUsers.map((user) => user._id) }
      });
    }
    if (searchConditions.length === 0) {
      filters._id = null;
    } else {
      filters.$and = [{ $or: searchConditions }];
    }
  }

  return filters;
};

const getAdminClaimSort = (sortBy) => {
  switch (sortBy) {
    case "oldest":
      return { createdAt: 1 };
    case "highest_fraud":
      return { fraudRiskScore: -1, createdAt: -1 };
    case "highest_amount":
      return { claimAmount: -1, createdAt: -1 };
    default:
      return { createdAt: -1 };
  }
};

module.exports = {
  appendStatusHistory,
  buildAdminClaimQuery,
  getAdminClaimSort,
  isValidTransition
};
