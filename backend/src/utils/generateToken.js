const jwt = require("jsonwebtoken");
const { config } = require("../config/env");

function generateToken(user) {
  return jwt.sign(
    {
      sub: user._id || user.id,
      role: user.role,
      email: user.email,
    },
    config.jwtSecret,
    {
      expiresIn: "7d",
    }
  );
}

module.exports = generateToken;
