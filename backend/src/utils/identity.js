function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function emailMatcher(value) {
  const normalizedEmail = normalizeEmail(value);
  return new RegExp(`^${escapeRegExp(normalizedEmail)}$`, "i");
}

module.exports = { emailMatcher, normalizeEmail };
