const User = require("../models/User");
const LoginLog = require("../models/LoginLog");
const RiskProfile = require("../models/RiskProfile");
const premiumEngine = require("../services/premiumEngine");
const { clerkClient, getAuth } = require("@clerk/express");
const z = require("zod");

const parseUserAgent = (ua = "") => {
  const s = String(ua || "");
  if (!s) return "Unknown device";
  let browser = "Browser";
  if (/Edg\//i.test(s)) browser = "Edge";
  else if (/OPR\//i.test(s) || /Opera/i.test(s)) browser = "Opera";
  else if (/Chrome\//i.test(s) && !/Edg\//i.test(s)) browser = "Chrome";
  else if (/Firefox\//i.test(s)) browser = "Firefox";
  else if (/Safari\//i.test(s) && !/Chrome\//i.test(s)) browser = "Safari";

  let os = "Unknown OS";
  if (/Windows/i.test(s)) os = "Windows";
  else if (/Android/i.test(s)) os = "Android";
  else if (/iPhone|iPad|iPod/i.test(s)) os = "iOS";
  else if (/Mac OS X|Macintosh/i.test(s)) os = "macOS";
  else if (/Linux/i.test(s)) os = "Linux";

  const device = /Mobile|Android|iPhone/i.test(s) ? "Mobile" : /iPad|Tablet/i.test(s) ? "Tablet" : "Desktop";
  return `${browser} · ${os} (${device})`;
};

const getClientIp = (req) => {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || null;
};

const extractClerkIdentity = (clerkUser) => {
  const rawEmail = clerkUser.emailAddresses?.[0]?.emailAddress || null;
  const email = rawEmail ? rawEmail.trim().toLowerCase() : null;
  const fullName =
    clerkUser.firstName || clerkUser.lastName
      ? `${clerkUser.firstName || ""} ${clerkUser.lastName || ""}`.trim()
      : clerkUser.username || email || "User";
  const extProvider = clerkUser.externalAccounts?.[0]?.provider || null;
  const authProvider = extProvider
    ? String(extProvider).replace(/^oauth_/, "")
    : clerkUser.emailAddresses?.[0]?.verification?.strategy || "email";
  const clerkLastSignInAt = clerkUser.lastSignInAt
    ? new Date(clerkUser.lastSignInAt)
    : null;
  const avatarUrl = clerkUser.imageUrl || null;
  return { email, fullName, authProvider, clerkLastSignInAt, avatarUrl };
};

const ensureUserFromClerk = async (clerkId) => {
  let user = await User.findOne({ clerkId });
  let clerkUser = null;
  try {
    clerkUser = await clerkClient.users.getUser(clerkId);
  } catch (err) {
    console.warn("[Auth] Clerk getUser warning:", err.message);
  }

  if (!user && clerkUser) {
    const { email, fullName, authProvider, clerkLastSignInAt, avatarUrl } =
      extractClerkIdentity(clerkUser);
    if (email) {
      user = await User.findOne({ email });
    }
    if (user) {
      user.clerkId = clerkId;
      if (!user.name) user.name = fullName;
      if (!user.avatarUrl && avatarUrl) user.avatarUrl = avatarUrl;
      if (authProvider) user.authProvider = authProvider;
      if (clerkLastSignInAt) user.clerkLastSignInAt = clerkLastSignInAt;
      await user.save();
    } else {
      const createPayload = {
        clerkId,
        name: fullName,
        role: "rider",
        isOnboarded: false,
        authProvider,
        clerkLastSignInAt,
        ...(email ? { email } : {}),
        ...(avatarUrl ? { avatarUrl } : {}),
        createdAt: new Date()
      };
      user = await User.create(createPayload);
    }
  } else if (user && clerkUser) {
    const { authProvider, clerkLastSignInAt, email } = extractClerkIdentity(clerkUser);
    const updates = {};
    if (email && !user.email) updates.email = email;
    if (authProvider && user.authProvider !== authProvider) updates.authProvider = authProvider;
    if (
      clerkLastSignInAt &&
      (!user.clerkLastSignInAt ||
        new Date(user.clerkLastSignInAt).getTime() !== clerkLastSignInAt.getTime())
    ) {
      updates.clerkLastSignInAt = clerkLastSignInAt;
    }
    if (Object.keys(updates).length > 0) {
      user = await User.findByIdAndUpdate(user._id, { $set: updates }, { returnDocument: "after" });
    }
  }

  return user;
};

const onboardingSchema = z.object({
  name: z.string().trim().min(2, "Full name is required").max(80).optional(),
  avatarUrl: z.string().max(2_500_000).nullable().optional(),
  phone: z.string().min(1, "Phone number is required"),
  city: z.string().min(1, "City is required"),
  pincode: z.string().min(1, "Pincode is required"),
  platform: z.enum(["Zomato", "Swiggy", "Amazon", "Zepto", "Blinkit"], {
    errorMap: () => ({ message: "Invalid platform selection" })
  }),
  averageDailyDeliveries: z.coerce
    .number()
    .positive("Average daily deliveries must be a positive number"),
  workHoursPerDay: z.coerce
    .number()
    .positive("Work hours per day must be a positive number"),
  location: z.object({
    lat: z.number().min(-90).max(90, "Invalid latitude"),
    lon: z.number().min(-180).max(180, "Invalid longitude")
  })
});

const authController = {
  me: async (req, res) => {
    try {
      const clerkId = req.clerkId;
      const user = await ensureUserFromClerk(clerkId);

      return res.status(200).json({
        user: user ? (user.toObject ? user.toObject() : user) : null,
        isOnboarded: Boolean(user?.isOnboarded)
      });
    } catch (error) {
      console.error("[Auth] me error:", error.message);
      return res.status(500).json({ message: "Unable to fetch profile" });
    }
  },

  heartbeat: async (req, res) => {
    try {
      const clerkId = req.clerkId;
      const now = new Date();
      await User.updateOne({ clerkId }, { $set: { lastActiveAt: now } });
      return res.status(200).json({
        alive: true,
        lastActiveAt: now.toISOString(),
        timeoutMs: 5 * 60 * 1000
      });
    } catch (error) {
      console.error("[Auth] heartbeat error:", error.message);
      return res.status(500).json({ message: "Unable to update session activity" });
    }
  },

  logout: async (req, res) => {
    try {
      const { userId, sessionId } = getAuth(req);
      if (userId && sessionId) {
        await User.updateOne(
          { clerkId: userId },
          { $set: { revokedSessionId: sessionId } }
        );
      }
      return res.status(200).json({ revoked: Boolean(userId && sessionId) });
    } catch (error) {
      console.error("[Auth] logout error:", error.message);
      return res.status(500).json({ message: "Unable to revoke session" });
    }
  },

  trackSessionEvent: async (req, res) => {
    try {
      const clerkId = req.clerkId;
      const { sessionId } = getAuth(req);
      const user = await ensureUserFromClerk(clerkId);
      if (!user) {
        return res.status(200).json({ tracked: false });
      }

      const now = new Date();
      const ipAddress = getClientIp(req);
      const userAgent = req.headers["user-agent"] || null;
      const deviceSummary = parseUserAgent(userAgent);
      const effectiveSessionId = sessionId || null;

      const isNewSession = effectiveSessionId
        ? user.lastSessionId !== effectiveSessionId
        : !user.lastLoginAt || now.getTime() - new Date(user.lastLoginAt).getTime() > 30 * 60 * 1000;

      if (isNewSession) {
        const existingLog = effectiveSessionId
          ? await LoginLog.findOne({ userId: user._id, sessionId: effectiveSessionId }).lean()
          : null;

        if (!existingLog) {
          await LoginLog.create({
            userId: user._id,
            clerkId,
            sessionId: effectiveSessionId,
            email: user.email || null,
            name: user.name || null,
            role: user.role || "rider",
            isOnboarded: Boolean(user.isOnboarded),
            authProvider: user.authProvider || null,
            ipAddress,
            userAgent,
            deviceSummary
          });
        }

        await User.findByIdAndUpdate(user._id, {
          $set: {
            lastLoginAt: now,
            lastActiveAt: now,
            lastLoginIp: ipAddress,
            lastUserAgent: userAgent,
            ...(effectiveSessionId ? { lastSessionId: effectiveSessionId } : {})
          },
          ...(!existingLog ? { $inc: { loginCount: 1 } } : {})
        });
      } else {
        await User.findByIdAndUpdate(user._id, {
          $set: {
            lastActiveAt: now,
            lastLoginIp: ipAddress || user.lastLoginIp,
            lastUserAgent: userAgent || user.lastUserAgent
          }
        });
      }

      return res.status(200).json({ tracked: true, newSession: isNewSession });
    } catch (error) {
      console.error("[Auth] trackSessionEvent error:", error.message);
      return res.status(500).json({ message: "Unable to record login event" });
    }
  },

  onboarding: async (req, res) => {
    try {
      const clerkId = req.clerkId;

      const parsed = onboardingSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          message: "Validation failed",
          errors: parsed.error.flatten().fieldErrors
        });
      }

      const {
        name: submittedName,
        avatarUrl: submittedAvatar,
        phone,
        city,
        pincode,
        platform,
        averageDailyDeliveries,
        workHoursPerDay,
        location
      } = parsed.data;

      // Fetch verified user details from Clerk (never trust client-submitted email)
      let clerkUser;
      try {
        clerkUser = await clerkClient.users.getUser(clerkId);
      } catch (err) {
        console.error("[Auth] Clerk getUser failed:", err.message);
        return res.status(500).json({ message: "Unable to verify Clerk identity" });
      }

      const rawEmail = clerkUser.emailAddresses[0]?.emailAddress || null;
      const email = rawEmail ? rawEmail.trim().toLowerCase() : null;
      const name =
        submittedName?.trim() ||
        (clerkUser.firstName && clerkUser.lastName
          ? `${clerkUser.firstName} ${clerkUser.lastName}`
          : clerkUser.username || email || "Rider");

      // Upsert by clerkId, or link an existing legacy account matching verified Clerk email
      let existingUser = await User.findOne({ clerkId });
      if (!existingUser && email) {
        existingUser = await User.findOne({ email });
      }

      const profileFields = {
        clerkId,
        name,
        ...(submittedAvatar ? { avatarUrl: submittedAvatar } : {}),
        ...(email ? { email } : {}),
        phone,
        city,
        pincode,
        platform,
        averageDailyDeliveries,
        workHoursPerDay,
        location,
        locationUpdatedAt: new Date(),
        isOnboarded: true
      };

      const user = existingUser
        ? await User.findByIdAndUpdate(
            existingUser._id,
            { $set: profileFields },
            { returnDocument: "after" }
          )
        : await User.create({
            ...profileFields,
            role: "rider",
            createdAt: new Date()
          });

      // Create or update RiskProfile for the rider
      let riskProfile = await RiskProfile.findOne({ userId: user._id });
      if (!riskProfile) {
        riskProfile = await premiumEngine.calculateRiskProfile(user._id);
      }

      return res.status(200).json({
        message: "Onboarding complete",
        user,
        riskProfile
      });
    } catch (error) {
      console.error("[Auth] Onboarding error:", error.message);
      if (error.code === 11000) {
        const dupField = Object.keys(error.keyPattern || {})[0] || "field";
        return res.status(409).json({
          message: `An account with that ${dupField} already exists`
        });
      }
      return res.status(500).json({ message: "Onboarding failed" });
    }
  },

  updateProfile: async (req, res) => {
    try {
      const clerkId = req.clerkId;
      const existing = await User.findOne({ clerkId });
      if (!existing) {
        return res.status(404).json({ message: "User profile not found" });
      }

      const schema = z.object({
        name: z.string().trim().min(2, "Name must be at least 2 characters").max(80).optional(),
        avatarUrl: z
          .string()
          .max(2_500_000)
          .refine(
            (v) => v.startsWith("data:image/") || v.startsWith("https://") || v.startsWith("http://"),
            "Avatar must be a valid image"
          )
          .nullable()
          .optional(),
        phone: z.string().trim().min(6, "Enter a valid phone number").max(20).optional(),
        city: z.string().trim().min(1, "City is required").max(80).optional(),
        pincode: z.string().trim().min(3, "Pincode is required").max(12).optional(),
        platform: z.enum(["Zomato", "Swiggy", "Amazon", "Zepto", "Blinkit"]).optional(),
        averageDailyDeliveries: z.coerce.number().positive("Must be positive").max(200).optional(),
        workHoursPerDay: z.coerce.number().positive("Must be positive").max(24).optional(),
        location: z
          .object({
            lat: z.number().min(-90).max(90),
            lon: z.number().min(-180).max(180)
          })
          .optional()
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          message: "Validation failed",
          errors: parsed.error.flatten().fieldErrors
        });
      }

      const updates = { ...parsed.data };
      if (updates.location) {
        updates.locationUpdatedAt = new Date();
      }
      const cityChanged = updates.city && updates.city !== existing.city;

      const updated = await User.findByIdAndUpdate(
        existing._id,
        { $set: updates },
        { returnDocument: "after" }
      );

      if (updates.name) {
        const parts = updates.name.trim().split(/\s+/);
        clerkClient.users
          .updateUser(clerkId, {
            firstName: parts[0],
            lastName: parts.slice(1).join(" ") || ""
          })
          .catch(() => {});
      }

      if (cityChanged) {
        premiumEngine.calculateRiskProfile(existing._id).catch(() => {});
      }

      return res.status(200).json({
        message: "Profile updated",
        user: updated
      });
    } catch (error) {
      if (error.code === 11000) {
        const dupField = Object.keys(error.keyPattern || {})[0] || "field";
        return res.status(409).json({
          message: `That ${dupField} is already linked to another account`
        });
      }
      console.error("[Auth] Profile update error:", error.message);
      return res.status(500).json({ message: "Unable to update profile" });
    }
  },

  getRiskProfile: async (req, res) => {
    try {
      const clerkId = req.clerkId;
      const user = await User.findOne({ clerkId });
      if (!user || !user.city) {
        return res.status(200).json({
          riskProfile: null,
          message: "Complete your profile during policy purchase"
        });
      }

      const profile = await RiskProfile.findOne({ userId: user._id });
      if (!profile) {
        const created = await premiumEngine.calculateRiskProfile(user._id);
        return res.status(200).json({ riskProfile: created });
      }

      const staleCutoff = Date.now() - 24 * 60 * 60 * 1000;
      if (profile.lastCalculatedAt && profile.lastCalculatedAt.getTime() < staleCutoff) {
        premiumEngine.calculateRiskProfile(user._id).catch((error) => {
          console.error("Risk profile refresh failed:", error.message);
        });
      }

      return res.status(200).json({ riskProfile: profile });
    } catch (error) {
      return res.status(500).json({ message: "Unable to fetch risk profile" });
    }
  },

  recalculateRiskProfile: async (req, res) => {
    try {
      const clerkId = req.clerkId;
      const user = await User.findOne({ clerkId });
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }
      const profile = await premiumEngine.calculateRiskProfile(user._id);
      return res.status(200).json({ riskProfile: profile });
    } catch (error) {
      return res.status(500).json({ message: "Unable to recalculate risk profile" });
    }
  }
};

module.exports = authController;
