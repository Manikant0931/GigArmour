const express = require("express");
const cors = require("cors");
const cron = require("node-cron");
const helmet = require("helmet");
const mongoose = require("mongoose");
const { clerkMiddleware } = require("@clerk/express");
require("dotenv").config();

const connectDB = require("./config/db");
const { seedPolicyPlans } = require("./migrations/seedPolicyPlans");

const authRoutes = require("./routes/auth");
const policyRoutes = require("./routes/policy");
const claimsRoutes = require("./routes/claims");
const weatherRoutes = require("./routes/weather");
const payoutRoutes = require("./routes/payout");
const adminRoutes = require("./routes/admin");
const triggerEngine = require("./services/triggerEngine");
const Policy = require("./models/Policy");
const Payout = require("./models/Payout");
const Claim = require("./models/Claim");
const { verifyRazorpayWebhook } = require("./services/payoutService");

const requiredEnv = ["MONGO_URI", "CLERK_SECRET_KEY", "CLERK_PUBLISHABLE_KEY"];
const missingEnv = requiredEnv.filter((key) => !process.env[key]);
if (missingEnv.length) {
  console.error(`[Startup] Missing required environment variables: ${missingEnv.join(", ")}`);
  if (!process.env.VERCEL) {
    process.exit(1);
  }
}
if (!process.env.RAZORPAY_ACCOUNT_NUMBER) {
  console.warn("[Startup] RAZORPAY_ACCOUNT_NUMBER is optional for startup but required to release approved payouts");
}

const app = express();
app.disable("x-powered-by");
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// CORS Configuration for production
const allowedOrigins = [
  'http://localhost:5173',     // Local development
  'http://localhost:5174',     // Alternative Vite port
  'http://localhost:3000',      // Alternative local dev
  'http://localhost:5175',      // Alternative Vite port
  'http://localhost:5176',      // Alternative Vite port
  process.env.FRONTEND_URL,     // Vercel frontend URL (set in Railway env)
  /vercel\.app$/                // Any Vercel preview deployment
].filter(Boolean);

console.log("[CORS] Allowed origins:", allowedOrigins);

const corsOptions = {
  origin: function (origin, callback) {
    // Allow requests with no origin (like mobile apps or node-cron)
    if (!origin) return callback(null, true);
    
    // Check if origin is allowed
    const isAllowed = allowedOrigins.some(allowed => {
      if (allowed instanceof RegExp) {
        return allowed.test(origin);
      }
      return allowed === origin;
    });
    
    if (isAllowed) {
      callback(null, true);
    } else {
      console.warn(`[CORS] Blocked origin: ${origin}`);
      callback(new Error('CORS policy violation'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  optionsSuccessStatus: 200
};

app.use(cors(corsOptions));
app.post("/api/payout/webhook", express.raw({ type: "application/json" }), async (req, res) => {
  const signature = req.headers["x-razorpay-signature"];
  if (!verifyRazorpayWebhook(req.body, signature)) {
    return res.status(401).json({ message: "Invalid webhook signature" });
  }
  try {
    const event = JSON.parse(req.body.toString("utf8"));
    const payoutEntity = event.payload?.payout?.entity;
    if (payoutEntity?.id) {
      const payout = await Payout.findOne({ razorpayPayoutId: payoutEntity.id });
      if (payout) {
        const processed = payoutEntity.status === "processed";
        payout.status = processed ? "processed" : ["failed", "reversed"].includes(payoutEntity.status) ? "failed" : "pending";
        payout.utr = payoutEntity.utr || payout.utr;
        payout.processedAt = processed ? new Date() : payout.processedAt;
        payout.failureReason = processed ? undefined : payoutEntity.failure_reason || payout.failureReason;
        await payout.save();

        const claim = await Claim.findById(payout.claimId);
        if (claim) {
          claim.paymentStatus = payout.status === "processed" ? "processed" : payout.status;
          claim.status = payout.status === "processed" ? "paid" : claim.status;
          claim.utr = payoutEntity.utr || claim.utr;
          if (payout.status === "processed") {
            claim.payoutBreakdown.paidAmount = payout.amount;
          }
          await claim.save();
        }
      }
    }
    return res.status(200).json({ received: true });
  } catch (error) {
    return res.status(400).json({ message: "Invalid webhook payload" });
  }
});
app.use(express.json({ limit: "3mb" }));

// Ensure DB connection & seed migration once per serverless cold start
let seededOnce = false;
const ensureDB = async () => {
  await connectDB();
  if (!seededOnce) {
    seededOnce = true;
    try {
      await seedPolicyPlans();
    } catch (error) {
      console.error("Migration failed:", error.message);
    }
  }
};

app.use(async (req, res, next) => {
  if (req.path === "/" || req.path === "/favicon.ico" || req.path === "/favicon.png") {
    return next();
  }
  try {
    await ensureDB();
    return next();
  } catch (error) {
    return res.status(500).json({ message: "Database connection unavailable" });
  }
});

// Health check endpoint - for Vercel/Railway monitoring
app.get("/", (req, res) => {
  res.json({ 
    status: "GigArmour backend running",
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || "development",
    uptime: process.uptime()
  });
});

// Health check with database status
app.get("/health", (req, res) => {
  const dbStatus = require("mongoose").connection.readyState;
  res.json({
    status: dbStatus === 1 ? "healthy" : "unhealthy",
    database: dbStatus === 1 ? "connected" : "disconnected",
    timestamp: new Date().toISOString()
  });
});

// Handle preflight requests for all routes
app.options(/.*/, cors(corsOptions));

// Clerk authentication middleware (global, before all /api/* routes)
app.use(clerkMiddleware());

app.use("/api/auth", authRoutes);
app.use("/api/policies", policyRoutes);
app.use("/api/claims", claimsRoutes);
app.use("/api/weather", weatherRoutes);
app.use("/api/payout", payoutRoutes);
app.use("/api/admin", adminRoutes);

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.statusCode || error.status || 500;
  const payload = {
    message: status >= 500 ? "Internal server error" : error.message,
    ...(error.code ? { code: error.code } : {})
  };
  if (process.env.NODE_ENV !== "production" && error.stack) {
    payload.stack = error.stack;
  }
  return res.status(status).json(payload);
});

const PORT = process.env.PORT || 5000;
let httpServer;
let triggerTask;

if (!process.env.VERCEL) {
  ensureDB().then(() => {
    const checkTriggersForAll = async () => {
      const today = new Date();
      const userIds = await Policy.find({
        status: "active",
        paymentStatus: "paid",
        razorpayPaymentId: { $exists: true, $nin: [null, ""] },
        weekEndDate: { $gt: today }
      }).distinct("userId");

      for (const userId of userIds) {
        await triggerEngine.checkTriggersForUser(userId);
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    };

    triggerTask = cron.schedule("*/30 * * * *", async () => {
      try {
        await checkTriggersForAll();
      } catch (error) {
        console.error("Trigger check failed:", error.message);
      }
    });

    httpServer = app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  });

  const shutdown = async (signal) => {
    console.log(`[Shutdown] Received ${signal}`);
    if (triggerTask) triggerTask.stop();
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    await mongoose.connection.close();
    process.exit(0);
  };

  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
}

module.exports = app;
