const jwt = require("jsonwebtoken");
const { config } = require("../config/env");

function generateToken(user, activeRole = user.role, options = {}) {
  return jwt.sign(
    {
      sub: user._id || user.id,
      role: activeRole,
      email: user.email,
      isDemo: Boolean(user.isDemo),
    },
    config.jwtSecret,
    {
      expiresIn: options.expiresIn || (user.isDemo ? "2h" : "7d"),
    }
  );
}

module.exports = generateToken;
