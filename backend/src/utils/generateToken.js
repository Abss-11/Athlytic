const jwt = require("jsonwebtoken");
const { config } = require("../config/env");
const { getUserRoles } = require("./userRoles");

function generateToken(user, activeRole = user.role, options = {}) {
  return jwt.sign(
    {
      sub: user._id || user.id,
      role: activeRole,
      // Entitled workspaces, so a dual-role account can open the other
      // workspace immediately while switch-role refreshes the active role.
      roles: getUserRoles(user),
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
