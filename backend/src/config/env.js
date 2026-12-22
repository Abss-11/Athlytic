const isProduction = process.env.NODE_ENV === "production" || process.env.VERCEL === "1";

const allowedOrigins = String(process.env.CORS_ORIGINS || "*")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const config = {
  port: Number(process.env.PORT || 5000),
  host: process.env.HOST || "127.0.0.1",
  mongoUri: process.env.MONGODB_URI || "",
  jwtSecret: process.env.JWT_SECRET || (isProduction ? "" : "athlytic-dev-secret"),
  allowedOrigins,
  isProduction,
};

function assertProductionConfig() {
  if (!config.isProduction) {
    return;
  }

  const missing = [];
  if (!config.mongoUri) missing.push("MONGODB_URI");
  if (!config.jwtSecret) missing.push("JWT_SECRET");

  if (missing.length > 0) {
    throw new Error(`Missing required production environment variables: ${missing.join(", ")}`);
  }
}

module.exports = {
  config,
  assertProductionConfig,
};
