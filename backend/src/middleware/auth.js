const jwt = require("jsonwebtoken");
const { config } = require("../config/env");

function protect(req, res, next) {
  // Authenticated responses contain account-specific data and must never be
  // served from a shared Vercel/CDN cache after a state-changing request.
  res.setHeader("Cache-Control", "private, no-store, max-age=0, must-revalidate");
  res.setHeader("Vary", "Authorization");
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Authentication token missing" });
  }

  try {
    const token = authHeader.split(" ")[1];
    req.user = jwt.verify(token, config.jwtSecret);
    const isRead = ["GET", "HEAD", "OPTIONS"].includes(req.method);
    const isWorkspaceSwitch = req.originalUrl?.split("?")[0].endsWith("/auth/switch-role");
    if (req.user.isDemo && !isRead && !isWorkspaceSwitch) {
      return res.status(403).json({ message: "Demo workspace is read-only. Create a free account to log your own data." });
    }
    return next();
  } catch (error) {
    return res.status(401).json({ message: "Invalid authentication token" });
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    const entitledRoles = Array.isArray(req.user?.roles) ? req.user.roles : [req.user?.role];
    if (!req.user || !allowedRoles.some((role) => entitledRoles.includes(role))) {
      return res.status(403).json({ message: "You do not have permission to access this resource." });
    }

    return next();
  };
}

module.exports = { protect, requireRole };
