const jwt = require("jsonwebtoken");
const { config } = require("../config/env");

function generateToken(user, activeRole = user.role) {
  return jwt.sign(
    {
      sub: user._id || user.id,
      role: activeRole,
      email: user.email,
    },
    config.jwtSecret,
    {
      expiresIn: "7d",
    }
  );
}

module.exports = generateToken;
