const SUPPORTED_ROLES = Object.freeze(["athlete", "coach"]);

function getUserRoles(user) {
  const roles = Array.isArray(user?.roles) ? user.roles : [];
  const legacyRole = user?.role;

  return [...new Set([...roles, legacyRole].filter((role) => SUPPORTED_ROLES.includes(role)))];
}

function hasUserRole(user, role) {
  return getUserRoles(user).includes(role);
}

module.exports = {
  SUPPORTED_ROLES,
  getUserRoles,
  hasUserRole,
};
