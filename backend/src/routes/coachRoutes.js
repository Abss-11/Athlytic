const express = require("express");
const mongoose = require("mongoose");
const { protect, requireRole } = require("../middleware/auth");
const User = require("../models/User");
const CoachAthleteLink = require("../models/CoachAthleteLink");
const Workout = require("../models/Workout");
const RunningData = require("../models/RunningData");
const SleepLog = require("../models/SleepLog");
const NutritionLog = require("../models/NutritionLog");
const Goal = require("../models/Goal");
const BiomarkerLog = require("../models/BiomarkerLog");

const { workouts, runningSessions, sleepLogs, nutritionLogs, goals } = require("../data/sampleData");
const { fallbackBiomarkers } = require("../data/fallbackData");
const { isDatabaseConnected } = require("../config/db");
const { normalizeDocument, createRecord } = require("../utils/persistence");
const {
  createOrRefreshInvite,
  findAthleteByEmail,
  findLink,
  findUserById,
  getInviteLookupFields,
  getStoredInviteCode,
  getActiveLink,
  getLinkForId,
  ensureValidPendingInvite,
  isExpired,
  listCoachAccessAuditLogs,
  listLinks,
  normalizePermissions,
  recordCoachAccess,
  serializeLink,
  toPublicUser,
  updateLink,
} = require("../utils/coachAccess");
const { hasUserRole } = require("../utils/userRoles");
const { buildInviteUrl, sendCoachInviteEmail } = require("../utils/inviteEmail");
const { dedupeBiomarkerRecords } = require("../utils/biomarkerDedupe");
const { validateGoalInput } = require("../utils/requestValidation");

const router = express.Router();

async function getCoachLinkOrDeny(req, res, athleteId, permission) {
  const link = await getActiveLink(req.user.sub, athleteId);
  if (!link) {
    res.status(403).json({ message: "This athlete has not granted you active access." });
    return null;
  }

  const permissions = normalizePermissions(link.permissions, { performance: false, biomarkers: false, medicalNotes: false });
  if (permission && !permissions[permission]) {
    res.status(403).json({ message: `Athlete consent does not include ${permission} access.` });
    return null;
  }

  return { link, permissions };
}

async function getAthleteOrNotFound(id) {
  const athlete = await findUserById(id);
  return hasUserRole(athlete, "athlete") ? athlete : null;
}

async function getCoachLinksWithAthletes(coachId, statuses = ["active"]) {
  const links = (await listLinks({ coachId })).filter((link) => statuses.includes(link.status));
  const rows = await Promise.all(
    links.map(async (link) => ({ link, athlete: await getAthleteOrNotFound(link.athleteId) })),
  );
  return rows.filter((row) =>
    hasUserRole(row.athlete, "athlete") || (["pending", "revoked"].includes(row.link.status) && Boolean(row.link.invitedEmail)),
  );
}

async function getAthleteLinksWithCoaches(athleteId) {
  const links = (await listLinks({ athleteId })).filter((link) => ["pending", "active"].includes(link.status));
  const rows = await Promise.all(
    links.map(async (link) => ({ link, coach: await findUserById(link.coachId) })),
  );
  return rows.filter((row) => hasUserRole(row.coach, "coach"));
}

function capPermissions(requestedPermissions, selectedPermissions) {
  return {
    performance: Boolean(requestedPermissions.performance && selectedPermissions.performance),
    nutrition: Boolean(requestedPermissions.nutrition && selectedPermissions.nutrition),
    biomarkers: Boolean(requestedPermissions.biomarkers && selectedPermissions.biomarkers),
    medicalNotes: Boolean(requestedPermissions.medicalNotes && selectedPermissions.medicalNotes),
  };
}

function clearInviteFields({ preserveLookupToken = false } = {}) {
  const fields = preserveLookupToken ? { inviteCode: 1, inviteExpiresAt: 1 } : { inviteCode: 1, inviteExpiresAt: 1 };
  if (!preserveLookupToken) {
    fields.inviteCodeHash = 1;
    fields.inviteCodeCiphertext = 1;
  }
  return { $unset: fields };
}

// Public so an invite can be opened before the athlete logs in.
router.get("/invites/:code", async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store, max-age=0, must-revalidate");
  res.setHeader("Vary", "Authorization");
  const link = await findLink({ inviteCode: req.params.code });
  if (!link || link.status !== "pending" || isExpired(link)) {
    return res.status(404).json({ message: "This invite is invalid or has expired." });
  }

  const coach = await findUserById(link.coachId);
  const athlete = await findUserById(link.athleteId);
  if (!coach || !hasUserRole(coach, "coach")) {
    return res.status(404).json({ message: "This invite is no longer available." });
  }

  return res.json({
    invite: serializeLink(link, athlete && hasUserRole(athlete, "athlete") ? athlete : null, coach),
    requestedPermissions: normalizePermissions(link.requestedPermissions || link.permissions),
  });
});

router.post("/invites/:code/respond", protect, requireRole("athlete"), async (req, res) => {
  const link = await findLink({ inviteCode: req.params.code });
  if (!link) {
    return res.status(404).json({ message: "This invite is invalid or has expired." });
  }

  const currentAthlete = await findUserById(req.user.sub);
  const invitedEmail = String(link.invitedEmail || "").trim().toLowerCase();
  const currentEmail = String(currentAthlete?.email || req.user.email || "").trim().toLowerCase();
  const belongsToAthlete = (candidate) => candidate.athleteId
    ? String(candidate.athleteId) === String(req.user.sub)
    : invitedEmail && invitedEmail === currentEmail;
  const belongsToCurrentAthlete = belongsToAthlete(link);

  if (link.status === "active") {
    if (!belongsToCurrentAthlete) {
      return res.status(403).json({
        message: `This invite is for ${invitedEmail}. Log in or register with that email to respond.`,
        invitedEmail,
      });
    }
    return res.json({ message: "Coach access was already accepted.", link: serializeLink(link) });
  }

  if (link.status !== "pending" || isExpired(link)) {
    return res.status(404).json({ message: "This invite is invalid or has expired." });
  }

  if (!belongsToCurrentAthlete) {
    return res.status(403).json({
      message: `This invite is for ${invitedEmail}. Log in or register with that email to respond.`,
      invitedEmail,
    });
  }

  const decision = String(req.body?.decision || "").toLowerCase();
  if (!["accept", "decline"].includes(decision)) {
    return res.status(400).json({ message: "Choose whether to accept or decline this invite." });
  }

  if (decision === "decline") {
    const updated = await updateLink(link.id, {
      status: "revoked",
      permissions: { performance: false, nutrition: false, biomarkers: false, medicalNotes: false },
      ...clearInviteFields(),
    });
    await recordCoachAccess({
      coachId: link.coachId,
      athleteId: req.user.sub,
      linkId: link.id,
      action: "invite_declined",
      actorId: req.user.sub,
      actorRole: "athlete",
      requestId: req.requestId,
    });
    return res.json({ message: "Coach invite declined.", link: serializeLink(updated) });
  }

  const accept = async (session) => {
    const currentLink = session
      ? (await CoachAthleteLink.findById(link.id).session(session).lean())
      : link;
    const normalizedLink = currentLink ? (session ? { id: String(currentLink._id), ...currentLink } : currentLink) : null;
    if (!normalizedLink) throw Object.assign(new Error("This invite is invalid or has expired."), { statusCode: 404 });
    if (normalizedLink.status === "active" && belongsToAthlete(normalizedLink)) return normalizedLink;
    if (normalizedLink.status !== "pending" || isExpired(normalizedLink) || !belongsToAthlete(normalizedLink)) {
      throw Object.assign(new Error("This invite is invalid or has expired."), { statusCode: 404 });
    }

    const requestedPermissions = normalizePermissions(normalizedLink.requestedPermissions || normalizedLink.permissions);
    const selectedPermissions = normalizePermissions(req.body?.permissions || {}, { performance: requestedPermissions.performance, nutrition: false, biomarkers: false, medicalNotes: false });
    const updated = await updateLink(normalizedLink.id, {
      ...(normalizedLink.athleteId ? {} : { athleteId: req.user.sub }),
      status: "active",
      permissions: capPermissions(requestedPermissions, selectedPermissions),
      ...getInviteLookupFields(normalizedLink),
      ...clearInviteFields({ preserveLookupToken: true }),
    }, { session });

    await recordCoachAccess({
      coachId: normalizedLink.coachId,
      athleteId: req.user.sub,
      linkId: normalizedLink.id,
      action: "invite_accepted",
      actorId: req.user.sub,
      actorRole: "athlete",
      requestId: req.requestId,
      details: { permissions: updated.permissions },
      session,
    });
    return updated;
  };

  try {
    let updated;
    if (isDatabaseConnected()) {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          updated = await accept(session);
        });
      } finally {
        await session.endSession();
      }
    } else {
      updated = await accept();
    }
    return res.json({ message: "Coach access accepted.", link: serializeLink(updated) });
  } catch (error) {
    if (error?.statusCode) return res.status(error.statusCode).json({ message: error.message });
    // A concurrent request may have completed successfully. Treat that as an
    // idempotent accept instead of consuming the invite twice or showing a
    // misleading invalid-link error.
    const current = await findLink({ inviteCode: req.params.code });
    if (current?.status === "active" && belongsToAthlete(current)) {
      return res.json({ message: "Coach access was already accepted.", link: serializeLink(current) });
    }
    return res.status(500).json({ message: "We could not save this coach consent. Please try again." });
  }
});

router.get("/athlete-links", protect, requireRole("athlete"), async (req, res) => {
  const rows = await getAthleteLinksWithCoaches(req.user.sub);
  return res.json({ links: rows.map(({ link, coach }) => serializeLink(link, null, coach)) });
});

router.patch("/athlete-links/:id/permissions", protect, requireRole("athlete"), async (req, res) => {
  const link = await getLinkForId(req.params.id);
  if (!link || String(link.athleteId) !== String(req.user.sub) || link.status !== "active") {
    return res.status(403).json({ message: "Active coach consent was not found." });
  }

  const requestedPermissions = normalizePermissions(link.requestedPermissions || link.permissions);
  const selectedPermissions = normalizePermissions(req.body?.permissions || {}, link.permissions);
  const updated = await updateLink(link.id, { permissions: capPermissions(requestedPermissions, selectedPermissions) });

  await recordCoachAccess({
    coachId: link.coachId,
    athleteId: req.user.sub,
    linkId: link.id,
    action: "scope_changed",
    actorId: req.user.sub,
    actorRole: "athlete",
    requestId: req.requestId,
    details: { permissions: updated.permissions },
  });

  return res.json({ message: "Coach visibility settings updated.", link: serializeLink(updated) });
});

router.post("/athlete-links/:id/revoke", protect, requireRole("athlete"), async (req, res) => {
  const link = await getLinkForId(req.params.id);
  if (!link || String(link.athleteId) !== String(req.user.sub)) {
    return res.status(403).json({ message: "Coach consent was not found." });
  }

  const updated = await updateLink(link.id, {
    status: "revoked",
    permissions: { performance: false, nutrition: false, biomarkers: false, medicalNotes: false },
    ...clearInviteFields(),
  });
  await recordCoachAccess({
    coachId: link.coachId,
    athleteId: req.user.sub,
    linkId: link.id,
    action: "link_revoked_by_athlete",
    actorId: req.user.sub,
    actorRole: "athlete",
    requestId: req.requestId,
  });
  return res.json({ message: "Coach access revoked immediately.", link: serializeLink(updated) });
});

router.get("/athlete-access-audit", protect, requireRole("athlete"), async (req, res) => {
  const logs = await listCoachAccessAuditLogs(req.user.sub);
  return res.json({ logs });
});

router.use(protect, requireRole("coach"));

router.post("/invites", async (req, res) => {
  const athleteEmail = String(req.body?.athleteEmail || "").trim().toLowerCase();
  if (!athleteEmail) {
    return res.status(400).json({ message: "Athlete email is required." });
  }
  if (!/^\S+@\S+\.\S+$/.test(athleteEmail)) {
    return res.status(400).json({ message: "Enter a valid athlete email address." });
  }

  const athlete = await findAthleteByEmail(athleteEmail);
  const athleteId = athlete?._id ? String(athlete._id) : athlete?.id;
  const existingLink = (athleteId ? await findLink({ coachId: req.user.sub, athleteId, status: { $in: ["pending", "active"] } }) : null)
    || await findLink({ coachId: req.user.sub, invitedEmail: athleteEmail, status: "pending" });
  if (existingLink?.status === "active") {
    return res.status(409).json({ message: "This athlete is already linked. Revoke the active link before sending a new invite." });
  }

  const createdLink = await createOrRefreshInvite({
    coachId: req.user.sub,
    athleteId: athlete?._id ? String(athlete._id) : athlete?.id,
    invitedEmail: athleteEmail,
    permissions: req.body?.permissions,
  });
  // Respond with the code as stored, re-read from persistence, so the link
  // displayed/copied/emailed at creation is exactly the pending-list link.
  const link = await ensureValidPendingInvite(await getLinkForId(createdLink.id) || createdLink);
  const coach = await findUserById(req.user.sub);
  const invite = {
    ...serializeLink(link, null, coach),
    inviteCode: getStoredInviteCode(link),
    inviteUrl: buildInviteUrl(req, getStoredInviteCode(link)),
  };
  const emailDelivery = await sendCoachInviteEmail({
    to: athleteEmail,
    coachName: coach?.name || "Your coach",
    inviteUrl: invite.inviteUrl,
    expiresAt: link.inviteExpiresAt,
    permissions: link.requestedPermissions || link.permissions,
  });
  if (emailDelivery.status !== "sent") {
    console.error({
      event: "coach_invite_email_not_sent",
      coachId: req.user.sub,
      invitedEmail: athleteEmail,
      status: emailDelivery.status,
      reason: emailDelivery.message,
    });
  }

  await recordCoachAccess({
    coachId: req.user.sub,
    athleteId,
    invitedEmail: athleteEmail,
    linkId: link.id,
    action: "invite_created",
    actorId: req.user.sub,
    actorRole: "coach",
    requestId: req.requestId,
    details: { emailDelivery: emailDelivery.status, permissions: link.requestedPermissions || link.permissions },
  });

  return res.status(201).json({
    id: invite.id,
    email: athleteEmail,
    scopes: invite.requestedPermissions || invite.permissions,
    status: invite.status,
    inviteUrl: invite.inviteUrl,
    expiresAt: invite.inviteExpiresAt,
    emailSent: emailDelivery.status === "sent",
    ...(emailDelivery.status === "sent" ? {} : { reason: emailDelivery.message || "Invite email was not sent." }),
    invite,
    emailDelivery,
  });
});

router.post("/links/:id/resend", async (req, res) => {
  let link = await getLinkForId(req.params.id);
  if (!link || String(link.coachId) !== String(req.user.sub)) {
    return res.status(404).json({ message: "Pending invite was not found." });
  }
  if (link.status !== "pending") {
    return res.status(410).json({ message: "Only pending invites can be resent." });
  }
  if (isExpired(link)) {
    link = await createOrRefreshInvite({
      coachId: req.user.sub,
      athleteId: link.athleteId,
      invitedEmail: link.invitedEmail,
      permissions: link.requestedPermissions || link.permissions,
    });
  } else {
    link = await ensureValidPendingInvite(link);
  }

  const coach = await findUserById(req.user.sub);
  const athlete = link.athleteId ? await getAthleteOrNotFound(link.athleteId) : null;
  const to = link.invitedEmail || athlete?.email;
  if (!to) {
    return res.status(422).json({ message: "This invite has no recipient email. Create a new invite." });
  }
  const invite = {
    ...serializeLink(link, null, coach),
    inviteCode: getStoredInviteCode(link),
    inviteUrl: buildInviteUrl(req, getStoredInviteCode(link)),
  };
  const emailDelivery = await sendCoachInviteEmail({
    to,
    coachName: coach?.name || "Your coach",
    inviteUrl: invite.inviteUrl,
    expiresAt: link.inviteExpiresAt,
    permissions: link.requestedPermissions || link.permissions,
  });
  await recordCoachAccess({
    coachId: req.user.sub,
    athleteId: link.athleteId,
    invitedEmail: to,
    linkId: link.id,
    action: "invite_resent",
    actorId: req.user.sub,
    actorRole: "coach",
    requestId: req.requestId,
    details: { emailDelivery: emailDelivery.status },
  });
  if (emailDelivery.status !== "sent") {
    console.error({ event: "coach_invite_email_not_sent", coachId: req.user.sub, invitedEmail: to, status: emailDelivery.status, reason: emailDelivery.message });
  }
  return res.status(200).json({
    id: invite.id,
    email: to,
    scopes: invite.requestedPermissions || invite.permissions,
    status: invite.status,
    inviteUrl: invite.inviteUrl,
    expiresAt: invite.inviteExpiresAt,
    emailSent: emailDelivery.status === "sent",
    ...(emailDelivery.status === "sent" ? {} : { reason: emailDelivery.message || "Invite email was not sent." }),
    invite,
    emailDelivery,
  });
});

router.get("/links", async (req, res) => {
  const rows = await getCoachLinksWithAthletes(req.user.sub, ["pending", "active", "revoked"]);
  const links = rows.map(({ link, athlete }) => ({
      ...serializeLink(link, link.status === "active" ? athlete : null),
      inviteCode: link.status === "pending" ? getStoredInviteCode(link) : undefined,
      inviteUrl: link.status === "pending" && getStoredInviteCode(link) ? buildInviteUrl(req, getStoredInviteCode(link)) : undefined,
    }));
  const byNewest = (left, right) => new Date(right.updatedAt || right.createdAt || 0) - new Date(left.updatedAt || left.createdAt || 0);
  links.sort(byNewest);
  return res.json({
    links,
    pending: links.filter((link) => link.status === "pending"),
    active: links.filter((link) => link.status === "active"),
    revoked: links.filter((link) => link.status === "revoked"),
  });
});

router.post("/links/:id/revoke", async (req, res) => {
  const link = await getLinkForId(req.params.id);
  if (!link || String(link.coachId) !== String(req.user.sub)) {
    return res.status(403).json({ message: "Coach link was not found." });
  }

  const updated = await updateLink(link.id, {
    status: "revoked",
    permissions: { performance: false, nutrition: false, biomarkers: false, medicalNotes: false },
    ...clearInviteFields(),
  });
  await recordCoachAccess({
    coachId: req.user.sub,
    athleteId: link.athleteId,
    invitedEmail: link.invitedEmail,
    linkId: link.id,
    action: "link_revoked_by_coach",
    actorId: req.user.sub,
    actorRole: "coach",
    requestId: req.requestId,
  });
  return res.json({ message: "Athlete access revoked immediately.", link: serializeLink(updated) });
});

router.get("/athletes", async (req, res) => {
  const rows = await getCoachLinksWithAthletes(req.user.sub, ["active"]);
  return res.json({
    athletes: rows.map(({ link, athlete }) => ({
      ...toPublicUser(athlete, normalizePermissions(link.permissions)),
      permissions: normalizePermissions(link.permissions),
      linkId: link.id,
    })),
  });
});

router.put("/athletes/:id/notes", async (req, res) => {
  const access = await getCoachLinkOrDeny(req, res, req.params.id, "medicalNotes");
  if (!access) return;

  const targetUser = await getAthleteOrNotFound(req.params.id);
  if (!targetUser) return res.status(404).json({ message: "Athlete not found." });

  if (typeof req.body?.notes !== "string" || req.body.notes.trim().length > 2000) return res.status(400).json({ message: "Notes must be text up to 2000 characters." });
  const notes = req.body.notes.trim();
  if (isDatabaseConnected()) {
    const currentProfile = targetUser.profile || {};
    const updated = await User.findByIdAndUpdate(
      req.params.id,
      { $set: { "profile.coachNotes": notes } },
      { returnDocument: "after", runValidators: true },
    );
    return res.json({ message: "Notes updated successfully.", athlete: toPublicUser(normalizeDocument(updated), access.permissions) });
  }

  targetUser.profile = { ...(targetUser.profile || {}), coachNotes: notes };
  return res.json({ message: "Notes updated successfully.", athlete: toPublicUser(targetUser, access.permissions) });
});

router.put("/athletes/:id/feedback", async (req, res) => {
  const access = await getCoachLinkOrDeny(req, res, req.params.id, "performance");
  if (!access) return;

  const targetUser = await getAthleteOrNotFound(req.params.id);
  if (!targetUser) return res.status(404).json({ message: "Athlete not found." });

  if (typeof req.body?.feedback !== "string" || req.body.feedback.trim().length > 2000) return res.status(400).json({ message: "Feedback must be text up to 2000 characters." });
  const feedback = req.body.feedback.trim();
  if (isDatabaseConnected()) {
    const currentProfile = targetUser.profile || {};
    const updated = await User.findByIdAndUpdate(
      req.params.id,
      { $set: { "profile.coachFeedback": feedback } },
      { returnDocument: "after", runValidators: true },
    );
    return res.json({ message: "Feedback updated successfully.", athlete: toPublicUser(normalizeDocument(updated), access.permissions) });
  }

  targetUser.profile = { ...(targetUser.profile || {}), coachFeedback: feedback };
  return res.json({ message: "Feedback updated successfully.", athlete: toPublicUser(targetUser, access.permissions) });
});

router.get("/athletes/:id/performance", async (req, res) => {
  const access = await getCoachLinkOrDeny(req, res, req.params.id);
  if (!access) return;

  const targetUser = await getAthleteOrNotFound(req.params.id);
  if (!targetUser) return res.status(404).json({ message: "Athlete not found." });

  let workoutsList = [];
  let runningList = [];
  let sleepList = [];
  let nutritionList = [];
  let goalsList = [];
  let biomarkersList = [];

  if (isDatabaseConnected()) {
    // Parallel lean queries: sequential awaits made coach views wait for
    // six round-trips in series.
    const empty = Promise.resolve([]);
    [workoutsList, runningList, sleepList, goalsList, nutritionList, biomarkersList] = await Promise.all([
      access.permissions.performance ? Workout.find({ athleteId: req.params.id }).lean() : empty,
      access.permissions.performance ? RunningData.find({ athleteId: req.params.id }).lean() : empty,
      access.permissions.performance ? SleepLog.find({ athleteId: req.params.id }).lean() : empty,
      access.permissions.performance ? Goal.find({ athleteId: req.params.id }).lean() : empty,
      access.permissions.nutrition ? NutritionLog.find({ athleteId: req.params.id }).lean() : empty,
      access.permissions.biomarkers ? BiomarkerLog.find({ athleteId: req.params.id }).lean() : empty,
    ]);
    if (access.permissions.biomarkers) biomarkersList = dedupeBiomarkerRecords(biomarkersList);
  } else {
    if (access.permissions.performance) {
      workoutsList = workouts.filter((entry) => entry.athleteId === req.params.id);
      runningList = runningSessions.filter((entry) => entry.athleteId === req.params.id);
      sleepList = sleepLogs.filter((entry) => entry.athleteId === req.params.id);
      goalsList = goals.filter((entry) => entry.athleteId === req.params.id);
    }
    if (access.permissions.nutrition) {
      nutritionList = nutritionLogs.filter((entry) => entry.athleteId === req.params.id);
    }
    if (access.permissions.biomarkers) {
      biomarkersList = dedupeBiomarkerRecords(fallbackBiomarkers.filter((entry) => entry.athleteId === req.params.id));
    }
  }

  const response = {
    athlete: toPublicUser(targetUser, access.permissions),
    workouts: workoutsList.map(normalizeDocument),
    running: runningList.map(normalizeDocument),
    sleep: sleepList.map(normalizeDocument),
    goals: goalsList.map(normalizeDocument),
  };
  if (access.permissions.nutrition) {
    response.nutrition = nutritionList.map(normalizeDocument);
  }
  if (access.permissions.biomarkers) {
    response.biomarkers = biomarkersList.map((entry) => { const doc = normalizeDocument(entry); delete doc.patientName; delete doc.fingerprint; if (Array.isArray(doc.markerFindings)) doc.markerFindings = doc.markerFindings.map(({ sourceSnippet, ...rest }) => rest); return doc; });
  }

  const viewId = String(req.get("x-coach-view-id") || req.requestId);
  if (access.permissions.biomarkers && response.biomarkers.length > 0) {
    await recordCoachAccess({
      coachId: req.user.sub,
      athleteId: req.params.id,
      linkId: access.link.id,
      action: "view_biomarkers",
      requestId: req.requestId,
      details: {
        auditVersion: 2,
        source: "athlete_performance",
        permission: "biomarkers",
        auditKey: `${access.link.id}:view_biomarkers:${viewId}`,
      },
    });
  }
  const medicalProfile = response.athlete?.profile || {};
  const containsMedicalData = [medicalProfile.medicalNotes, medicalProfile.recentIllness, medicalProfile.recentInjuries]
    .some((value) => typeof value === "string" && value.trim().length > 0)
    || (Array.isArray(medicalProfile.allergies) && medicalProfile.allergies.length > 0);
  if (access.permissions.medicalNotes && containsMedicalData) {
    await recordCoachAccess({
      coachId: req.user.sub,
      athleteId: req.params.id,
      linkId: access.link.id,
      action: "view_medical_notes",
      requestId: req.requestId,
      details: {
        auditVersion: 2,
        source: "athlete_performance",
        permission: "medicalNotes",
        auditKey: `${access.link.id}:view_medical_notes:${viewId}`,
      },
    });
  }

  return res.json(response);
});

router.post("/athletes/:id/goals", async (req, res) => {
  const access = await getCoachLinkOrDeny(req, res, req.params.id, "performance");
  if (!access) return;

  const athlete = await getAthleteOrNotFound(req.params.id);
  if (!athlete) return res.status(404).json({ message: "Athlete not found." });

  const validated = validateGoalInput(req.body || {});
  if (validated.errors?.length) return res.status(400).json({ message: validated.errors[0].message || "Invalid goal." });
  const payload = { ...validated.data, athleteId: req.params.id, source: "coach", assignedByCoachId: req.user.sub };
  const entry = await createRecord({
    model: Goal,
    fallback: goals,
    payload,
    transform: (value, length) => ({ id: `goal-${length + 1}`, ...value }),
  });

  return res.status(201).json(entry);
});

module.exports = router;
