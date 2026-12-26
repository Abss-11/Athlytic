const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { config } = require("./config/env");
const authRoutes = require("./routes/authRoutes");
const profileRoutes = require("./routes/profileRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const nutritionRoutes = require("./routes/nutritionRoutes");
const runningRoutes = require("./routes/runningRoutes");
const sleepRoutes = require("./routes/sleepRoutes");
const workoutRoutes = require("./routes/workoutRoutes");
const goalRoutes = require("./routes/goalRoutes");
const communityRoutes = require("./routes/communityRoutes");
const reportRoutes = require("./routes/reportRoutes");
const integrationRoutes = require("./routes/integrationRoutes");
const coachRoutes = require("./routes/coachRoutes");
const biomarkerRoutes = require("./routes/biomarkerRoutes");
const { captureException: captureSentry } = require("./utils/sentry");

const app = express();
app.disable("x-powered-by");
app.set("etag", "strong");
// Vercel terminates the request before it reaches Express. Trust its single
// proxy hop so rate limiting can safely derive the client IP from forwarded headers.
app.set("trust proxy", 1);
const frontendDistPath = path.resolve(__dirname, "../../frontend/dist");
const frontendIndexPath = path.join(frontendDistPath, "index.html");
const hasBuiltFrontend = fs.existsSync(frontendIndexPath);
const isVercel = Boolean(process.env.VERCEL);

app.use(helmet({ crossOriginResourcePolicy: false }));
app.use((req, res, next) => {
  req.requestId = req.headers["x-request-id"] || crypto.randomUUID();
  res.setHeader("x-request-id", req.requestId);
  next();
});
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || config.allowedOrigins.includes("*") || config.allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error("Origin is not allowed by CORS."));
    },
  })
);
app.use(express.json({ limit: "1mb" }));
// Authenticated reads: private + revalidate lets browsers use ETag 304s
// instead of re-downloading unchanged payloads; never shared-cached.
app.use("/api", (req, res, next) => {
  if (req.method === "GET") res.setHeader("Cache-Control", "private, no-cache");
  next();
});
app.use(express.urlencoded({ extended: false }));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many authentication attempts. Please try again later." },
});
const inviteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  // Keep integration tests isolated from the production threshold while
  // preserving the same limiter behavior in deployed environments.
  limit: process.env.NODE_ENV === "test" ? 1000 : 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many invite requests. Please try again later." },
});
app.use("/api/auth", authLimiter);
app.use(["/api/coach/invites", "/api/coach/links"], inviteLimiter);

app.get("/api", (_req, res) => {
  res.json({
    name: "Athlytic API",
    status: "healthy",
    modules: ["auth", "profile", "dashboard", "nutrition", "running", "sleep", "workouts", "goals", "community", "reports", "integrations", "coach", "biomarkers"],
  });
});

app.get("/api/health", (_req, res) => {
  const { isDatabaseConnected } = require("./config/db");
  const connected = isDatabaseConnected();

  res.status(connected || !config.isProduction ? 200 : 503).json({
    status: connected ? "healthy" : "degraded",
    database: connected ? "connected" : "disconnected",
    environment: config.isProduction ? "production" : "development",
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/nutrition", nutritionRoutes);
app.use("/api/running", runningRoutes);
app.use("/api/sleep", sleepRoutes);
app.use("/api/workouts", workoutRoutes);
app.use("/api/goals", goalRoutes);
app.use("/api/community", communityRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/integrations", integrationRoutes);
app.use("/api/coach", coachRoutes);
app.use("/api/biomarkers", biomarkerRoutes);

if (!isVercel && hasBuiltFrontend) {
  app.use(express.static(frontendDistPath));

  app.use((req, res, next) => {
    if (req.path.startsWith("/api")) {
      return next();
    }

    return res.sendFile(frontendIndexPath);
  });
} else if (!isVercel) {
  app.get("/", (_req, res) => {
    res.json({
      message: "Athlytic frontend build not found. Run `npm run build:full` from the project root.",
      api: "/api",
    });
  });
}

app.use((req, res, next) => {
  if (req.path.startsWith("/api")) {
    return res.status(404).json({ message: "API route not found.", requestId: req.requestId });
  }

  return next();
});

app.use((error, _req, res, _next) => {
  console.error({ requestId: _req.requestId, error });
  // Optional Sentry (free tier): inert unless SENTRY_DSN is set. Only
  // server errors are reported; no headers/bodies/tokens are sent.
  if ((error.statusCode || 500) >= 500) {
    captureSentry(error, { requestId: _req.requestId, method: _req.method, path: _req.path, statusCode: error.statusCode || 500 });
  }
  res.status(error.statusCode || 500).json({
    message: config.isProduction ? "Unexpected server error" : error.message || "Unexpected server error",
    requestId: _req.requestId,
  });
});

module.exports = app;
