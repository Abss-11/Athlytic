const crypto = require("crypto");
const mongoose = require("mongoose");
const CoachAccessAuditLog = require("../models/CoachAccessAuditLog");
const CoachAthleteLink = require("../models/CoachAthleteLink");
const User = require("../models/User");
const { sampleUsers } = require("../data/sampleData");
const { isDatabaseConnected } = require("../config/db");
const { normalizeDocument } = require("./persistence");
const { hasUserRole } = require("./userRoles");
const { config } = require("../config/env");
const { normalizeEmail } = require("./identity");

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_PERMISSIONS = Object.freeze({ performance: true, nutrition: false, biomarkers: false, medicalNotes: false });
const fallbackLinks = [];
const fallbackAuditLogs = [];
const inviteCreationLocks = new Map();
const inviteRepairLocks = new Map();

function getId(value) {
  return value?._id ? String(value._id) : String(value?.id || value || "");
}

function hashInviteCode(code) {
  return crypto.createHash("sha256").update(String(code || "")).digest("hex");
}

function inviteCipherKey() {
  return crypto.createHash("sha256").update(config.jwtSecret || "athlytic-dev-secret").digest();
}

function encryptInviteCode(code) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", inviteCipherKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(code), "utf8"), cipher.final()]);
  return [iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(".");
}

function decryptInviteCode(ciphertext) {
  if (!ciphertext) return "";
  try {
    const [ivValue, tagValue, dataValue] = String(ciphertext).split(".");
    const decipher = crypto.createDecipheriv("aes-256-gcm", inviteCipherKey(), Buffer.from(ivValue, "base64url"));
    decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(dataValue, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}

function getStoredInviteCode(link) {
  return getRecoverableInviteCode(link);
}

function inviteCodeMatchesStoredHash(link, inviteCode) {
  return Boolean(inviteCode && link?.inviteCodeHash === hashInviteCode(inviteCode));
}

function getInviteLookupFields(link) {
  const inviteCode = getStoredInviteCode(link);
  if (!inviteCode) return {};
  return buildInviteLookupFields(inviteCode, link);
}

function buildInviteLookupFields(inviteCode, existing = {}) {
  if (!inviteCode) return {};
  const inviteCodeHash = hashInviteCode(inviteCode);
  const existingCode = decryptInviteCode(existing?.inviteCodeCiphertext);
  const existingIsConsistent = existing?.inviteCodeHash === inviteCodeHash && existingCode === inviteCode;
  return {
    inviteCodeHash,
    inviteCodeCiphertext: existingIsConsistent ? existing.inviteCodeCiphertext : encryptInviteCode(inviteCode),
  };
}

function getValidatedInviteCode(link) {
  if (!link?.inviteCodeHash || !link?.inviteCodeCiphertext) return "";
  const decrypted = decryptInviteCode(link.inviteCodeCiphertext);
  return decrypted && hashInviteCode(decrypted) === link.inviteCodeHash ? decrypted : "";
}

function getRecoverableInviteCode(link) {
  // Legacy plaintext (read-only recovery) or a ciphertext that validates
  // against the stored hash is the already-shared code: lookup fields can be
  // rebuilt from it without rotating. A ciphertext that does not validate
  // against the hash is ambiguous corruption, so it is not trusted; the
  // caller rotates to a fresh code instead of guessing.
  if (link?.inviteCode) return link.inviteCode;
  const validated = getValidatedInviteCode(link);
  if (validated) return validated;
  return link?.inviteCodeHash ? "" : decryptInviteCode(link?.inviteCodeCiphertext) || "";
}

async function repairInviteLookupFields(link, inviteCode) {
  const consistent = !link.inviteCode
    && link.inviteCodeHash === hashInviteCode(inviteCode)
    && decryptInviteCode(link.inviteCodeCiphertext) === inviteCode;
  if (consistent) return withInviteCode(link, inviteCode);
  const repaired = await updateLink(link.id, { ...buildInviteLookupFields(inviteCode, link), $unset: { inviteCode: 1 } });
  return withInviteCode(repaired || link, inviteCode);
}

async function ensureValidPendingInvite(link, { renewExpired = false } = {}) {
  if (!link || link.status !== "pending") return link;
  if (isExpired(link) && !renewExpired) return link;
  const recoverableCode = !isExpired(link) ? getRecoverableInviteCode(link) : "";
  if (recoverableCode) return repairInviteLookupFields(link, recoverableCode);

  // Only rotate when no previously displayable code can be recovered (or the
  // invite expired and is being renewed): rotation invalidates shared links.
  const key = String(link.id);
  const previous = (inviteRepairLocks.get(key) || Promise.resolve()).catch(() => undefined);
  const current = previous.then(async () => {
    const latest = await getLinkForId(link.id) || link;
    if (latest.status !== "pending") return latest;
    if (isExpired(latest) && !renewExpired) return latest;
    const currentCode = !isExpired(latest) ? getRecoverableInviteCode(latest) : "";
    if (currentCode) return repairInviteLookupFields(latest, currentCode);

    const inviteCode = crypto.randomBytes(24).toString("base64url");
    const updated = await updateLink(latest.id, {
      ...buildInviteLookupFields(inviteCode),
      $unset: { inviteCode: 1 },
      inviteExpiresAt: isExpired(latest) || !latest.inviteExpiresAt
        ? new Date(Date.now() + INVITE_TTL_MS)
        : latest.inviteExpiresAt,
    });
    return withInviteCode(updated, inviteCode);
  });
  inviteRepairLocks.set(key, current);
  try {
    return await current;
  } finally {
    if (inviteRepairLocks.get(key) === current) inviteRepairLocks.delete(key);
  }
}

function withInviteCode(link, inviteCode) {
  return link ? { ...link, inviteCode } : link;
}

function normalizePermissions(value = {}, fallback = DEFAULT_PERMISSIONS) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const pick = (key) => typeof source[key] === "boolean" ? source[key] : source[key] === "false" ? false : source[key] === "true" ? true : Boolean(fallback[key]);
  return { performance: pick("performance"), nutrition: pick("nutrition"), biomarkers: pick("biomarkers"), medicalNotes: pick("medicalNotes") };
}

function matchesFilter(record, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    if (expected && typeof expected === "object" && Array.isArray(expected.$in)) {
      return expected.$in.map(String).includes(String(record[key]));
    }
    return String(record[key]) === String(expected);
  });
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
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) return null;

  if (isDatabaseConnected()) {
    const user = normalizeDocument(await User.findOne({ email: { $regex: `^${normalizedEmail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } }));
    return hasUserRole(user, "athlete") ? user : null;
  }

  return sampleUsers.find((entry) => hasUserRole(entry, "athlete") && entry.email.toLowerCase() === normalizedEmail) || null;
}

async function findLink(filter) {
  if (isDatabaseConnected()) {
    if (filter.inviteCode) {
      const { inviteCode, ...rest } = filter;
      const hashed = normalizeDocument(await CoachAthleteLink.findOne({ ...rest, inviteCodeHash: hashInviteCode(inviteCode) }).sort({ updatedAt: -1 }));
      if (hashed) return hashed;
      // Self-heal legacy/corrupted rows where the encrypted or plaintext code
      // shown to the coach does not match the stored lookup hash. The code
      // itself is the bearer secret, so an exact match is sufficient proof.
      const candidates = (await CoachAthleteLink.find({ ...rest, status: { $in: ["pending", "active"] } }).sort({ updatedAt: -1 }).lean()).map(normalizeDocument);
      const matched = candidates.find((entry) => getStoredInviteCode(entry) === inviteCode);
      if (matched) {
        const repaired = await updateLink(matched.id, {
          ...buildInviteLookupFields(inviteCode),
          $unset: { inviteCode: 1 },
        });
        return withInviteCode(repaired || matched, inviteCode);
      }
    }
    return normalizeDocument(await CoachAthleteLink.findOne(filter).sort({ updatedAt: -1 }));
  }

  if (filter.inviteCode) {
    const { inviteCode, ...rest } = filter;
    return fallbackLinks.find((entry) => matchesFilter(entry, rest) && getStoredInviteCode(entry) === inviteCode) || null;
  }
  return [...fallbackLinks]
    .filter((entry) => matchesFilter(entry, filter))
    .sort((left, right) => new Date(right.updatedAt || right.createdAt) - new Date(left.updatedAt || left.createdAt))[0] || null;
}

async function expirePendingLinks(links) {
  return Promise.all(links.map(async (link) => {
    if (link.status !== "pending") return link;
    if (isExpired(link)) {
      return updateLink(link.id, {
        status: "revoked",
        permissions: { performance: false, nutrition: false, biomarkers: false, medicalNotes: false },
        $unset: { inviteCode: 1, inviteCodeHash: 1, inviteCodeCiphertext: 1, inviteExpiresAt: 1 },
      });
    }
    return ensureValidPendingInvite(link);
  }));
}

async function listLinks(filter = {}) {
  if (isDatabaseConnected()) {
    const links = (await CoachAthleteLink.find(filter).sort({ updatedAt: -1 }).lean()).map(normalizeDocument);
    return expirePendingLinks(links);
  }

  return expirePendingLinks(fallbackLinks.filter((entry) => matchesFilter(entry, filter)));
}

async function updateLink(id, updates, { session } = {}) {
  if (isDatabaseConnected()) {
    const directUpdates = Object.fromEntries(Object.entries(updates).filter(([key]) => !key.startsWith("$")));
    const mongoUpdates = updates.$unset ? { $set: directUpdates, $unset: updates.$unset } : updates;
    let query = CoachAthleteLink.findByIdAndUpdate(id, mongoUpdates, { returnDocument: "after", runValidators: true });
    if (session) query = query.session(session);
    const updated = await query.lean();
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

async function createOrRefreshInviteUnlocked({ coachId, athleteId, invitedEmail, permissions }) {
  const normalizedInvitedEmail = normalizeEmail(invitedEmail);
  if (!normalizedInvitedEmail) {
    throw new Error("An invite email is required.");
  }

  const requestedPermissions = normalizePermissions(permissions);
  const inviteCode = crypto.randomBytes(24).toString("base64url");
  const payload = {
    coachId,
    ...(athleteId ? { athleteId } : {}),
    invitedEmail: normalizedInvitedEmail,
    status: "pending",
    inviteCodeHash: hashInviteCode(inviteCode),
    inviteCodeCiphertext: encryptInviteCode(inviteCode),
    inviteExpiresAt: new Date(Date.now() + INVITE_TTL_MS),
    permissions: requestedPermissions,
    requestedPermissions,
  };
  const existing = (athleteId
    ? await findLink({ coachId, athleteId, status: "pending" })
      || await findLink({ coachId, athleteId, status: "revoked" })
      || await findLink({ coachId, athleteId, status: "active" })
    : null) || await findLink({ coachId, invitedEmail: normalizedInvitedEmail, status: "pending" });

  if (existing) {
    // Reuse a live pending token for duplicate submissions. Revoked links are
    // reactivated with a fresh token and seven-day expiry.
    if (existing.status === "pending") {
      const repaired = await ensureValidPendingInvite(existing, { renewExpired: true });
      const existingCode = repaired?.inviteCode || getValidatedInviteCode(repaired) || inviteCode;
      const updated = await updateLink(repaired.id, {
        requestedPermissions,
        permissions: requestedPermissions,
        inviteExpiresAt: repaired.inviteExpiresAt || payload.inviteExpiresAt,
        ...buildInviteLookupFields(existingCode, repaired),
        $unset: { inviteCode: 1 },
      });
      return withInviteCode(updated, existingCode);
    }
    const updated = await updateLink(existing.id, { ...payload, $unset: { inviteCode: 1 } });
    return withInviteCode(updated, inviteCode);
  }

  if (isDatabaseConnected()) {
    try {
      return withInviteCode(normalizeDocument(await CoachAthleteLink.create(payload)), inviteCode);
    } catch (error) {
      if (error?.code !== 11000) throw error;
      const concurrent = await findLink({ coachId, invitedEmail: normalizedInvitedEmail, status: "pending" });
      if (!concurrent) throw error;
      const repaired = await ensureValidPendingInvite(concurrent, { renewExpired: true });
      const existingCode = repaired?.inviteCode || getValidatedInviteCode(repaired) || inviteCode;
      const updated = await updateLink(repaired.id, {
        requestedPermissions,
        permissions: requestedPermissions,
        inviteExpiresAt: repaired.inviteExpiresAt || payload.inviteExpiresAt,
        ...buildInviteLookupFields(existingCode, repaired),
        $unset: { inviteCode: 1 },
      });
      return withInviteCode(updated, existingCode);
    }
  }

  const created = toFallbackLink(payload, fallbackLinks.length);
  fallbackLinks.push(created);
  return withInviteCode(created, inviteCode);
}

async function createOrRefreshInvite(args) {
  const key = `${String(args.coachId)}:${normalizeEmail(args.invitedEmail)}`;
  const previous = (inviteCreationLocks.get(key) || Promise.resolve()).catch(() => undefined);
  const current = previous.then(() => createOrRefreshInviteUnlocked(args));
  inviteCreationLocks.set(key, current);
  try {
    return await current;
  } finally {
    if (inviteCreationLocks.get(key) === current) inviteCreationLocks.delete(key);
  }
}

async function claimPendingInvitesForAthlete(athlete) {
  if (!athlete || !hasUserRole(athlete, "athlete")) return [];

  const athleteId = getId(athlete);
  const invitedEmail = normalizeEmail(athlete.email);
  if (!athleteId || !invitedEmail) return [];

  if (isDatabaseConnected()) {
    const pendingLinks = await CoachAthleteLink.find({
      invitedEmail,
      status: "pending",
      $or: [{ athleteId: { $exists: false } }, { athleteId: null }],
    }).lean();

    return Promise.all(
      pendingLinks.map((link) =>
        CoachAthleteLink.findByIdAndUpdate(link._id, { $set: { athleteId } }, { returnDocument: "after", runValidators: true }).lean()
          .then(normalizeDocument),
      ),
    );
  }

  const claimed = [];
  fallbackLinks.forEach((link) => {
    if (
      link.status === "pending" &&
      !link.athleteId &&
      normalizeEmail(link.invitedEmail) === invitedEmail
    ) {
      link.athleteId = athleteId;
      link.updatedAt = new Date().toISOString();
      claimed.push(link);
    }
  });
  return claimed;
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

async function recordCoachAccess({ coachId, athleteId, linkId, action, requestId, actorId, actorRole, invitedEmail, details, session }) {
  const payload = {
    coachId,
    ...(athleteId ? { athleteId } : {}),
    ...(actorId ? { actorId } : {}),
    ...(actorRole ? { actorRole } : {}),
    ...(invitedEmail ? { invitedEmail: normalizeEmail(invitedEmail) } : {}),
    linkId,
    action,
    requestId,
    ...(details ? { details } : {}),
  };
  const auditKey = details?.auditKey;
  if (auditKey) payload.auditKey = auditKey;
  if (isDatabaseConnected()) {
    if (auditKey) {
      let query = CoachAccessAuditLog.updateOne({ auditKey }, { $setOnInsert: payload }, { upsert: true });
      if (session) query = query.session(session);
      await query;
    } else {
      await CoachAccessAuditLog.create([payload], { session });
    }
    return;
  }

  if (auditKey && fallbackAuditLogs.some((entry) => entry.auditKey === auditKey)) return;
  fallbackAuditLogs.push({ id: `audit-${fallbackAuditLogs.length + 1}`, ...payload, createdAt: new Date().toISOString() });
}

async function listCoachAccessAuditLogs(athleteId) {
  const sensitiveViewActions = new Set(["view_biomarkers", "view_medical_notes"]);
  const isVerifiedSensitiveView = (log) => !sensitiveViewActions.has(log.action) || log.details?.auditVersion === 2;
  if (isDatabaseConnected()) {
    // Legacy sensitive-view rows did not record whether consent was granted.
    // Keep them in storage for audit retention, but do not present unverifiable
    // rows as trusted history after the authorization fix.
    const logs = (await CoachAccessAuditLog.find({ athleteId }).sort({ createdAt: -1 }).lean()).filter(isVerifiedSensitiveView);
    return Promise.all(
      logs.map(async (log) => {
        const coach = await findUserById(log.coachId);
        return {
          id: getId(log),
          action: log.action,
          details: log.details,
          createdAt: log.createdAt,
          coach: coach ? { id: getId(coach), name: coach.name, email: coach.email } : undefined,
        };
      }),
    );
  }

  return fallbackAuditLogs
    .filter((entry) => String(entry.athleteId) === String(athleteId))
    .filter(isVerifiedSensitiveView)
    .sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt))
    .map((entry) => {
      const coach = sampleUsers.find((user) => String(user.id) === String(entry.coachId));
      return {
        id: entry.id,
        action: entry.action,
        details: entry.details,
        createdAt: entry.createdAt,
        coach: coach ? { id: coach.id, name: coach.name, email: coach.email } : undefined,
      };
    });
}

async function removeCoachAccessDataForUser(userId) {
  if (isDatabaseConnected()) {
    await Promise.all([
      CoachAthleteLink.deleteMany({ $or: [{ coachId: userId }, { athleteId: userId }] }),
      CoachAccessAuditLog.deleteMany({ $or: [{ coachId: userId }, { athleteId: userId }, { actorId: userId }] }),
    ]);
    return;
  }

  for (let index = fallbackLinks.length - 1; index >= 0; index -= 1) {
    if (String(fallbackLinks[index].coachId) === String(userId) || String(fallbackLinks[index].athleteId) === String(userId)) {
      fallbackLinks.splice(index, 1);
    }
  }
  for (let index = fallbackAuditLogs.length - 1; index >= 0; index -= 1) {
    const entry = fallbackAuditLogs[index];
    if ([entry.coachId, entry.athleteId, entry.actorId].some((id) => String(id) === String(userId))) {
      fallbackAuditLogs.splice(index, 1);
    }
  }
}

function sanitizeProfile(profile = {}, permissions = {}) {
  const sanitized = {};
  if (profile.sport) sanitized.sport = profile.sport;
  if (permissions.performance) {
    for (const k of ["age","weight","height","bodyFatPercent","sex","activityLevel","goalType","goalsSummary","coachFeedback","coachNotes"]) if (profile[k] !== undefined) sanitized[k]=profile[k];
  }
  if (permissions.nutrition && profile.dietaryPreference) sanitized.dietaryPreference = profile.dietaryPreference;
  if (permissions.medicalNotes) {
    for (const k of ["medicalNotes","recentIllness","recentInjuries","allergies"]) if (profile[k] !== undefined) sanitized[k]=profile[k];
  }
  return sanitized;
}

function toPublicUser(user, permissions = {}) {
  return {
    id: getId(user),
    name: user.name,
    email: user.email,
    role: hasUserRole(user, "athlete") ? "athlete" : user.role,
    roles: Array.isArray(user.roles) && user.roles.length > 0 ? user.roles : [user.role],
    profile: sanitizeProfile(user.profile || {}, permissions),
  };
}

function serializeLink(link, athlete, coach) {
  return {
    id: getId(link),
    status: link.status,
    permissions: normalizePermissions(link.permissions, { performance: false, nutrition: false, biomarkers: false, medicalNotes: false }),
    requestedPermissions: normalizePermissions(link.requestedPermissions || link.permissions, { performance: false, nutrition: false, biomarkers: false, medicalNotes: false }),
    inviteExpiresAt: link.inviteExpiresAt,
    invitedEmail: link.invitedEmail || athlete?.email,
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
  claimPendingInvitesForAthlete,
  findAthleteByEmail,
  findLink,
  findUserById,
  getActiveLink,
  getLinkForId,
  isExpired,
  listLinks,
  normalizePermissions,
  getStoredInviteCode,
  inviteCodeMatchesStoredHash,
  getInviteLookupFields,
  buildInviteLookupFields,
  ensureValidPendingInvite,
  recordCoachAccess,
  listCoachAccessAuditLogs,
  removeCoachAccessDataForUser,
  sanitizeProfile,
  serializeLink,
  toPublicUser,
  updateLink,
  fallbackLinks,
  fallbackAuditLogs,
};
