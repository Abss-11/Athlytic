const crypto = require("crypto");
const mongoose = require("mongoose");
const CoachAccessAuditLog = require("../models/CoachAccessAuditLog");
const CoachAthleteLink = require("../models/CoachAthleteLink");
const User = require("../models/User");
const { sampleUsers } = require("../data/sampleData");
const { isDatabaseConnected } = require("../config/db");
const { normalizeDocument } = require("./persistence");

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_PERMISSIONS = Object.freeze({ performance: true, biomarkers: false, medicalNotes: false });
const fallbackLinks = [];
const fallbackAuditLogs = [];

function getId(value) {
  return value?._id ? String(value._id) : String(value?.id || value || "");
}

function normalizePermissions(value = {}, fallback = DEFAULT_PERMISSIONS) {
  return {
    performance: typeof value.performance === "boolean" ? value.performance : Boolean(fallback.performance),
    biomarkers: typeof value.biomarkers === "boolean" ? value.biomarkers : Boolean(fallback.biomarkers),
    medicalNotes: typeof value.medicalNotes === "boolean" ? value.medicalNotes : Boolean(fallback.medicalNotes),
  };
}

function matchesFilter(record, filter) {
  return Object.entries(filter).every(([key, expected]) => String(record[key]) === String(expected));
}

function toFallbackLink(payload, index) {
  return {
    id: `link-${index + 1}`,
    ...payload,
    createdAt: payload.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

async function findUserById(id) {
  if (isDatabaseConnected()) {
    if (!mongoose.isValidObjectId(id)) return null;
    return normalizeDocument(await User.findById(id));
  }

  return sampleUsers.find((entry) => entry.id === String(id)) || null;
}

async function findAthleteByEmail(email) {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  if (!normalizedEmail) return null;

  if (isDatabaseConnected()) {
    return normalizeDocument(await User.findOne({ email: normalizedEmail, role: "athlete" }));
  }

  return sampleUsers.find((entry) => entry.role === "athlete" && entry.email.toLowerCase() === normalizedEmail) || null;
}

async function findLink(filter) {
  if (isDatabaseConnected()) {
    return normalizeDocument(await CoachAthleteLink.findOne(filter));
  }

  return fallbackLinks.find((entry) => matchesFilter(entry, filter)) || null;
}

async function listLinks(filter = {}) {
  if (isDatabaseConnected()) {
    const links = await CoachAthleteLink.find(filter).sort({ updatedAt: -1 }).lean();
    return links.map(normalizeDocument);
  }

  return fallbackLinks.filter((entry) => matchesFilter(entry, filter));
}

async function updateLink(id, updates) {
  if (isDatabaseConnected()) {
    const directUpdates = Object.fromEntries(Object.entries(updates).filter(([key]) => !key.startsWith("$")));
    const mongoUpdates = updates.$unset ? { $set: directUpdates, $unset: updates.$unset } : updates;
    const updated = await CoachAthleteLink.findByIdAndUpdate(id, mongoUpdates, { new: true, runValidators: true }).lean();
    return normalizeDocument(updated);
  }

  const index = fallbackLinks.findIndex((entry) => String(entry.id) === String(id));
  if (index === -1) return null;

  const nextLink = { ...fallbackLinks[index] };
  Object.entries(updates.$unset || {}).forEach(([key]) => {
    delete nextLink[key];
  });

  fallbackLinks[index] = {
    ...nextLink,
    ...Object.fromEntries(Object.entries(updates).filter(([key]) => key !== "$unset")),
    updatedAt: new Date().toISOString(),
  };
  return fallbackLinks[index];
}

async function createOrRefreshInvite({ coachId, athleteId, permissions }) {
  const requestedPermissions = normalizePermissions(permissions);
  const payload = {
    coachId,
    athleteId,
    status: "pending",
    inviteCode: crypto.randomBytes(24).toString("base64url"),
    inviteExpiresAt: new Date(Date.now() + INVITE_TTL_MS),
    permissions: requestedPermissions,
    requestedPermissions,
  };
  const existing = await findLink({ coachId, athleteId });

  if (existing) {
    return updateLink(existing.id, payload);
  }

  if (isDatabaseConnected()) {
    return normalizeDocument(await CoachAthleteLink.create(payload));
  }

  const created = toFallbackLink(payload, fallbackLinks.length);
  fallbackLinks.push(created);
  return created;
}

async function getActiveLink(coachId, athleteId) {
  return findLink({ coachId, athleteId, status: "active" });
}

async function getLinkForId(id) {
  if (isDatabaseConnected()) {
    if (!mongoose.isValidObjectId(id)) return null;
    return normalizeDocument(await CoachAthleteLink.findById(id));
  }

  return fallbackLinks.find((entry) => String(entry.id) === String(id)) || null;
}

async function recordCoachAccess({ coachId, athleteId, linkId, action, requestId }) {
  const payload = { coachId, athleteId, linkId, action, requestId };
  if (isDatabaseConnected()) {
    await CoachAccessAuditLog.create(payload);
    return;
  }

  fallbackAuditLogs.push({ id: `audit-${fallbackAuditLogs.length + 1}`, ...payload, createdAt: new Date().toISOString() });
}

function sanitizeProfile(profile = {}, permissions = {}) {
  const sanitized = { ...profile };
  if (!permissions.medicalNotes) {
    delete sanitized.medicalNotes;
    delete sanitized.recentIllness;
    delete sanitized.recentInjuries;
    delete sanitized.allergies;
  }
  return sanitized;
}

function toPublicUser(user, permissions = {}) {
  return {
    id: getId(user),
    name: user.name,
    email: user.email,
    role: user.role,
    profile: sanitizeProfile(user.profile || {}, permissions),
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
    loginCount: user.loginCount || 0,
  };
}

function serializeLink(link, athlete, coach) {
  return {
    id: getId(link),
    status: link.status,
    permissions: normalizePermissions(link.permissions, { performance: false, biomarkers: false, medicalNotes: false }),
    requestedPermissions: normalizePermissions(link.requestedPermissions || link.permissions, { performance: false, biomarkers: false, medicalNotes: false }),
    inviteExpiresAt: link.inviteExpiresAt,
    createdAt: link.createdAt,
    updatedAt: link.updatedAt,
    athlete: athlete ? { id: getId(athlete), name: athlete.name, email: athlete.email } : undefined,
    coach: coach ? { id: getId(coach), name: coach.name, email: coach.email } : undefined,
  };
}

function isExpired(link) {
  return Boolean(link.inviteExpiresAt && new Date(link.inviteExpiresAt).getTime() <= Date.now());
}

module.exports = {
  DEFAULT_PERMISSIONS,
  INVITE_TTL_MS,
  createOrRefreshInvite,
  findAthleteByEmail,
  findLink,
  findUserById,
  getActiveLink,
  getLinkForId,
  isExpired,
  listLinks,
  normalizePermissions,
  recordCoachAccess,
  sanitizeProfile,
  serializeLink,
  toPublicUser,
  updateLink,
};
