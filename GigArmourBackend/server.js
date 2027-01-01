const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const cron = require("node-cron");
const helmet = require("helmet");
const mongoose = require("mongoose");
const { clerkMiddleware } = require("@clerk/express");
require("dotenv").config();

const connectDB = require("./config/db");
const { seedPolicyPlans } = require("./migrations/seedPolicyPlans");
const policyController = require("./controllers/policyController");
const { generalLimiter } = require("./middleware/rateLimiter");

const authRoutes = require("./routes/auth");
const policyRoutes = require("./routes/policy");
const claimsRoutes = require("./routes/claims");
const weatherRoutes = require("./routes/weather");
const payoutRoutes = require("./routes/payout");
const adminRoutes = require("./routes/admin");
const triggerEngine = require("./services/triggerEngine");

const requiredEnv = ["MONGO_URI", "CLERK_SECRET_KEY", "CLERK_PUBLISHABLE_KEY"];
const missingEnv = requiredEnv.filter((key) => !process.env[key]);
if (missingEnv.length) {
  console.error(`[Startup] Missing required environment variables: ${missingEnv.join(", ")}`);
  if (!process.env.VERCEL) {
    process.exit(1);
  }
}

const app = express();
app.disable("x-powered-by");
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// CORS Configuration for production
const allowedOrigins = [
  'http://localhost:5173',     // Local development
  'http://127.0.0.1:5173',     // Local Vite loopback
  'http://localhost:5174',     // Alternative Vite port
  'http://127.0.0.1:5174',     // Vite loopback on alternate port
  'http://localhost:3000',      // Alternative local dev
  'http://localhost:5175',      // Alternative Vite port
  'http://localhost:5176',      // Alternative Vite port
  process.env.FRONTEND_URL,     // Vercel frontend URL (set in Railway env)
  /^https:\/\/.*\.vercel\.app$/ // Vercel preview deployments
].filter(Boolean);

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
      const corsError = new Error("CORS policy violation");
      corsError.statusCode = 403;
      callback(corsError);
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  optionsSuccessStatus: 200
};

app.use(cors(corsOptions));
app.use(cookieParser());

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

app.post(
  "/api/policies/webhook",
  express.raw({ type: "application/json" }),
  async (req, res, next) => {
    try {
      await ensureDB();
      return policyController.razorpayWebhook(req, res);
    } catch (error) {
      return next(error);
    }
  }
);

app.use(express.json({ limit: "3mb" }));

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

app.use("/api", generalLimiter);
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
    triggerTask = cron.schedule("*/30 * * * *", async () => {
      try {
        await triggerEngine.checkTriggersForAll();
      } catch (error) {
        console.error("Trigger check failed:", error.message);
      }
    });

    httpServer = app.listen(PORT, () => {
      console.info(`Server running on port ${PORT}`);
    });
  });

  const shutdown = async (signal) => {
    console.info(`[Shutdown] Received ${signal}`);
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
