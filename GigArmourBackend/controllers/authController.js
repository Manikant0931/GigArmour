const User = require("../models/User");
const LoginLog = require("../models/LoginLog");
const RiskProfile = require("../models/RiskProfile");
const Session = require("../models/Session");
const premiumEngine = require("../services/premiumEngine");
const {
  REFRESH_COOKIE_NAME,
  createSessionRecord,
  rotateRefreshSession,
  revokeSessionByToken,
  revokeSessionFamily,
  getClearCookieOptions,
  buildSessionMeta
} = require("../services/sessionService");
const { clerkClient, getAuth } = require("@clerk/express");
const z = require("zod");
const {
  getCityByName,
  isLocationInsideCity,
  formatUnsupportedCityMessage,
  formatOutsideGeofenceMessage
} = require("../config/cities");

const formatZodError = (zodError, fallback = "Invalid input") =>
  zodError?.issues?.[0]?.message || fallback;

const FIELD_LABELS = {
  email: "email address",
  phone: "phone number",
  upiId: "UPI ID",
  clerkId: "account"
};
const { fingerprintRequest } = require("../utils/fraudFingerprint");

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
  upiId: z.string().trim().regex(/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/, "Enter a valid UPI ID"),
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

  createSession: async (req, res) => {
    try {
      const clerkId = req.clerkId;
      const user = await ensureUserFromClerk(clerkId);
      if (!user) {
        return res.status(404).json({ message: "Unable to resolve user identity" });
      }

      const ipAddress = getClientIp(req);
      const userAgent = req.headers["user-agent"] || null;

      // Clear any previous session cookie family on re-login
      const oldToken = req.cookies?.[REFRESH_COOKIE_NAME];
      if (oldToken) {
        await revokeSessionByToken(oldToken, "replaced_by_new_login").catch(() => {});
      }

      const { session, accessToken, rawRefreshToken, cookieOptions, expiresIn } =
        await createSessionRecord({
          user,
          clerkId,
          userAgent,
          ipAddress
        });

      res.cookie(REFRESH_COOKIE_NAME, rawRefreshToken, cookieOptions);

      return res.status(200).json({
        accessToken,
        expiresIn,
        user: user.toObject ? user.toObject() : user,
        isOnboarded: Boolean(user.isOnboarded),
        session: buildSessionMeta(session)
      });
    } catch (error) {
      console.error("[Auth] createSession error:", error.message);
      return res.status(500).json({ message: "Unable to create session" });
    }
  },

  refreshSession: async (req, res) => {
    try {
      const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
      if (!rawRefreshToken) {
        return res.status(200).json({ authenticated: false, accessToken: null });
      }

      const ipAddress = getClientIp(req);
      const userAgent = req.headers["user-agent"] || null;
      const extendActivity = req.body?.extendActivity !== false;

      const {
        session,
        user,
        accessToken,
        rawRefreshToken: nextToken,
        cookieOptions,
        expiresIn
      } = await rotateRefreshSession({
        rawRefreshToken,
        userAgent,
        ipAddress,
        extendActivity
      });

      res.cookie(REFRESH_COOKIE_NAME, nextToken, cookieOptions);

      return res.status(200).json({
        accessToken,
        expiresIn,
        user: user.toObject ? user.toObject() : user,
        isOnboarded: Boolean(user.isOnboarded),
        session: buildSessionMeta(session)
      });
    } catch (error) {
      res.clearCookie(REFRESH_COOKIE_NAME, getClearCookieOptions());
      const status = error.statusCode || 401;
      return res.status(status).json({
        message: error.message || "Session expired",
        code: error.code || "SESSION_EXPIRED"
      });
    }
  },

  pingSession: async (req, res) => {
    try {
      const now = new Date();
      if (req.session?._id) {
        await Session.updateOne(
          { _id: req.session._id, revokedAt: null },
          { $set: { lastActivityAt: now } }
        );
      }
      if (req.user?._id) {
        await User.updateOne({ _id: req.user._id }, { $set: { lastActiveAt: now } });
      } else if (req.clerkId) {
        await User.updateOne({ clerkId: req.clerkId }, { $set: { lastActiveAt: now } });
      }
      return res.status(200).json({
        alive: true,
        lastActivityAt: now.toISOString(),
        session: req.session ? buildSessionMeta(req.session) : null
      });
    } catch (error) {
      console.error("[Auth] pingSession error:", error.message);
      return res.status(500).json({ message: "Unable to extend session" });
    }
  },

  heartbeat: async (req, res) => {
    return authController.pingSession(req, res);
  },

  logout: async (req, res) => {
    try {
      const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
      if (rawRefreshToken) {
        await revokeSessionByToken(rawRefreshToken, "logout").catch(() => {});
      }
      if (req.session?.familyId) {
        await revokeSessionFamily(req.session.familyId, "logout").catch(() => {});
      }
      const { userId, sessionId } = getAuth(req);
      if (userId && sessionId) {
        await User.updateOne(
          { clerkId: userId },
          { $set: { revokedSessionId: sessionId } }
        ).catch(() => {});
      }
      res.clearCookie(REFRESH_COOKIE_NAME, getClearCookieOptions());
      return res.status(200).json({ loggedOut: true });
    } catch (error) {
      console.error("[Auth] logout error:", error.message);
      res.clearCookie(REFRESH_COOKIE_NAME, getClearCookieOptions());
      return res.status(200).json({ loggedOut: true });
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
      const userAgent = req.headers["user-agent"] || null;
      const { ipHash, deviceFingerprint } = fingerprintRequest(req);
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
            ipHash,
            deviceFingerprint,
            deviceSummary
          });
        }

        await User.findByIdAndUpdate(user._id, {
          $set: {
            lastLoginAt: now,
            lastActiveAt: now,
            lastIpHash: ipHash,
            deviceFingerprint,
            ...(effectiveSessionId ? { lastSessionId: effectiveSessionId } : {})
          },
          ...(!existingLog ? { $inc: { loginCount: 1 } } : {})
        });
      } else {
        await User.findByIdAndUpdate(user._id, {
          $set: {
            lastActiveAt: now,
            ...(ipHash ? { lastIpHash: ipHash } : {}),
            ...(deviceFingerprint ? { deviceFingerprint } : {})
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
          message: formatZodError(parsed.error, "Check your onboarding details"),
          errors: parsed.error.flatten().fieldErrors
        });
      }

      const {
        name: submittedName,
        avatarUrl: submittedAvatar,
        phone,
        upiId,
        city,
        pincode,
        platform,
        averageDailyDeliveries,
        workHoursPerDay,
        location
      } = parsed.data;

      const canonicalCity = getCityByName(city);
      if (!canonicalCity) {
        return res.status(400).json({
          message: formatUnsupportedCityMessage(city, location.lat, location.lon),
          code: "CITY_NOT_SUPPORTED"
        });
      }
      if (!isLocationInsideCity(canonicalCity.name, location.lat, location.lon)) {
        return res.status(400).json({
          message: formatOutsideGeofenceMessage(canonicalCity, location.lat, location.lon),
          code: "OUTSIDE_CITY_GEOFENCE"
        });
      }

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
        upiId,
        city: canonicalCity.name,
        pincode,
        platform,
        averageDailyDeliveries,
        workHoursPerDay,
        location,
        locationUpdatedAt: new Date(),
        lastKnownLocation: {
          lat: location.lat,
          lng: location.lon,
          updatedAt: new Date()
        },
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
        const label = FIELD_LABELS[dupField] || dupField;
        return res.status(409).json({
          message: `An account with that ${label} already exists`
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
          message: formatZodError(parsed.error, "Check your profile details"),
          errors: parsed.error.flatten().fieldErrors
        });
      }

      const updates = { ...parsed.data };
      if (updates.city) {
        const canonicalCity = getCityByName(updates.city);
        if (!canonicalCity) {
          return res.status(400).json({
            message: formatUnsupportedCityMessage(updates.city, updates.location?.lat, updates.location?.lon),
            code: "CITY_NOT_SUPPORTED"
          });
        }
        updates.city = canonicalCity.name;
        if (updates.location && !isLocationInsideCity(canonicalCity.name, updates.location.lat, updates.location.lon)) {
          return res.status(400).json({
            message: formatOutsideGeofenceMessage(canonicalCity, updates.location.lat, updates.location.lon),
            code: "OUTSIDE_CITY_GEOFENCE"
          });
        }
      }
      if (updates.location) {
        const updatedAt = new Date();
        updates.locationUpdatedAt = updatedAt;
        updates.lastKnownLocation = {
          lat: updates.location.lat,
          lng: updates.location.lon,
          updatedAt
        };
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
        const label = FIELD_LABELS[dupField] || dupField;
        return res.status(409).json({
          message: `That ${label} is already linked to another account`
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
