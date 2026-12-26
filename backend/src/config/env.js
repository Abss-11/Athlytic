const isProduction = process.env.NODE_ENV === "production" || process.env.VERCEL === "1";

const allowedOrigins = String(process.env.CORS_ORIGINS || "*")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

// Defensively normalize MONGODB_URI: hosting dashboards invite paste
// mistakes such as surrounding whitespace/newlines, wrapping quotes, an
// "MONGODB_URI=" / "export MONGODB_URI=" prefix, or stray text before the
// scheme. Extract the URI itself so a formatting slip cannot take
// production down with "Invalid scheme". The value is never logged.
function normalizeMongoUri(raw) {
  let value = String(raw || "").trim();
  if (!value) return "";
  const schemeIndex = value.search(/mongodb(\+srv)?:\/\//i);
  if (schemeIndex > 0) value = value.slice(schemeIndex);
  value = value.trim().split(/\s+/)[0].replace(/^["'`]+/, "").replace(/["'`;]+\s*$/, "").trim();
  return value;
}

const config = {
  port: Number(process.env.PORT || 5000),
  host: process.env.HOST || "127.0.0.1",
  mongoUri: normalizeMongoUri(process.env.MONGODB_URI),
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
  normalizeMongoUri,
};
