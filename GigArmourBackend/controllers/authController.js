const User = require("../models/User");
const RiskProfile = require("../models/RiskProfile");
const premiumEngine = require("../services/premiumEngine");
const { clerkClient } = require("@clerk/express");
const z = require("zod");

const onboardingSchema = z.object({
  name: z.string().trim().min(2, "Full name is required").max(80).optional(),
  avatarUrl: z.string().max(2_500_000).nullable().optional(),
  phone: z.string().min(1, "Phone number is required"),
  city: z.string().min(1, "City is required"),
  pincode: z.string().min(1, "Pincode is required"),
  platform: z.enum(["Zomato", "Swiggy", "Amazon", "Zepto", "Blinkit"], {
    errorMap: () => ({ message: "Invalid platform selection" })
  }),
  averageDailyDeliveries: z
    .string()
    .refine((val) => !isNaN(Number(val)) && Number(val) > 0, {
      message: "Average daily deliveries must be a positive number"
    })
    .transform((val) => Number(val)),
  workHoursPerDay: z
    .string()
    .refine((val) => !isNaN(Number(val)) && Number(val) > 0, {
      message: "Work hours per day must be a positive number"
    })
    .transform((val) => Number(val)),
  location: z.object({
    lat: z.number().min(-90).max(90, "Invalid latitude"),
    lon: z.number().min(-180).max(180, "Invalid longitude")
  })
});

const authController = {
  me: async (req, res) => {
    try {
      const clerkId = req.clerkId;
      const user = await User.findOne({ clerkId }).lean();

      return res.status(200).json({
        user: user || null,
        isOnboarded: Boolean(user?.isOnboarded)
      });
    } catch (error) {
      return res.status(500).json({ message: "Unable to fetch profile" });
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
