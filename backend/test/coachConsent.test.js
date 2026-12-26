process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "coach-consent-test-secret";
process.env.MONGODB_URI = "";
process.env.INVITE_EMAIL_TEST_MODE = "1";
process.env.PASSWORD_RESET_EMAIL_TEST_MODE = "1";

const assert = require("node:assert/strict");
const test = require("node:test");
const request = require("supertest");
const app = require("../src/app");

async function register(name, email, role) {
  const response = await request(app).post("/api/auth/register").send({
    name,
    email,
    password: "password123",
    role,
    sport: role === "athlete" ? "Track" : "Performance coaching",
  });
  assert.equal(response.status, 201);
  return response.body;
}

function asUser(token) {
  const withAuth = (method, path) => request(app)[method](path).set("Authorization", `Bearer ${token}`);
  return {
    get: (path) => withAuth("get", path),
    post: (path) => withAuth("post", path),
    put: (path) => withAuth("put", path),
    patch: (path) => withAuth("patch", path),
    delete: (path) => withAuth("delete", path),
  };
}

test("coach access requires athlete consent and respects every permission toggle", async () => {
  const unique = Date.now();
  const coach = await register("Consent Coach", `coach-${unique}@example.com`, "coach");
  const athlete = await register("Consent Athlete", `athlete-${unique}@example.com`, "athlete");
  const otherAthlete = await register("Other Athlete", `other-athlete-${unique}@example.com`, "athlete");

  const coachClient = asUser(coach.token);
  const athleteClient = asUser(athlete.token);
  const otherAthleteClient = asUser(otherAthlete.token);

  const unlinkedRoster = await coachClient.get("/api/coach/athletes");
  assert.equal(unlinkedRoster.status, 200);
  assert.deepEqual(unlinkedRoster.body.athletes, []);
  const unlinkedDashboard = await coachClient.get("/api/dashboard/coach");
  assert.equal(unlinkedDashboard.status, 200);
  assert.equal(unlinkedDashboard.body.monitoredAthletes, 0);
  assert.equal(unlinkedDashboard.body.averageCompliance, null);
  assert.deepEqual(unlinkedDashboard.body.notes, []);

  const unlinkedPerformance = await coachClient.get(`/api/coach/athletes/${athlete.user.id}/performance`);
  assert.equal(unlinkedPerformance.status, 403);

  const unlinkedGoalWrite = await coachClient.post(`/api/coach/athletes/${athlete.user.id}/goals`).send({
    title: "Private goal",
    category: "strength",
    targetValue: 10,
    unit: "kg",
  });
  assert.equal(unlinkedGoalWrite.status, 403);

  const unlinkedNotes = await coachClient.put(`/api/coach/athletes/${athlete.user.id}/notes`).send({ notes: "private" });
  assert.equal(unlinkedNotes.status, 403);

  const inviteResponse = await coachClient.post("/api/coach/invites").send({
    athleteEmail: athlete.user.email,
    permissions: { performance: true, nutrition: true, biomarkers: true, medicalNotes: true },
  });
  assert.equal(inviteResponse.status, 201);
  assert.equal(inviteResponse.body.emailDelivery.status, "sent");
  assert.equal(inviteResponse.body.emailDelivery.provider, "test");
  assert.match(inviteResponse.body.invite.inviteUrl, /\/coach-consent\?code=/);
  assert.equal(Object.hasOwn(inviteResponse.body.invite, "athlete"), false);
  const inviteCode = inviteResponse.body.invite.inviteCode;
  const linkId = inviteResponse.body.invite.id;

  const pendingLinks = await coachClient.get("/api/coach/links");
  assert.equal(pendingLinks.status, 200);
  assert.equal(Object.hasOwn(pendingLinks.body.links[0], "athlete"), false);

  const publicInvite = await request(app).get(`/api/coach/invites/${inviteCode}`);
  assert.equal(publicInvite.status, 200);
  assert.equal(publicInvite.body.invite.coach.name, coach.user.name);
  assert.deepEqual(publicInvite.body.requestedPermissions, { performance: true, nutrition: true, biomarkers: true, medicalNotes: true });

  const wrongAthleteResponse = await otherAthleteClient.post(`/api/coach/invites/${inviteCode}/respond`).send({ decision: "accept" });
  assert.equal(wrongAthleteResponse.status, 403);
  assert.match(wrongAthleteResponse.body.message, new RegExp(athlete.user.email, "i"));
  const stillPendingAfterMismatch = await coachClient.get("/api/coach/links");
  assert.equal(stillPendingAfterMismatch.body.pending.some((link) => link.id === linkId), true);

  const accepted = await athleteClient.post(`/api/coach/invites/${inviteCode}/respond`).send({
    decision: "accept",
    permissions: { performance: true, nutrition: false, biomarkers: false, medicalNotes: false },
  });
  assert.equal(accepted.status, 200);
  const repeatedAccept = await athleteClient.post(`/api/coach/invites/${inviteCode}/respond`).send({ decision: "accept" });
  assert.equal(repeatedAccept.status, 200);
  assert.equal(repeatedAccept.body.link.status, "active");

  await athleteClient.put("/api/profile/me").send({ profile: { medicalNotes: "private medical context" } });
  const biomarker = await athleteClient.post("/api/biomarkers").send({ hemoglobin: 13.4 });
  assert.equal(biomarker.status, 201);

  const duplicateBiomarker = await athleteClient.post("/api/biomarkers").send({ hemoglobin: 13.4 });
  assert.equal(duplicateBiomarker.status, 200);
  assert.equal(duplicateBiomarker.body.duplicate, true);

  const linkedPerformance = await coachClient.get(`/api/coach/athletes/${athlete.user.id}/performance`);
  assert.equal(linkedPerformance.status, 200);
  assert.equal(Object.hasOwn(linkedPerformance.body, "biomarkers"), false);
  assert.equal(Object.hasOwn(linkedPerformance.body, "nutrition"), false);
  assert.equal(Object.hasOwn(linkedPerformance.body.athlete.profile, "medicalNotes"), false);
  assert.equal(Object.hasOwn(linkedPerformance.body.athlete.profile, "recentIllness"), false);
  const linkedDashboard = await coachClient.get("/api/dashboard/coach");
  assert.equal(linkedDashboard.body.monitoredAthletes, 1);

  const auditWhileSensitiveScopesAreOff = await athleteClient.get("/api/coach/athlete-access-audit");
  assert.equal(auditWhileSensitiveScopesAreOff.status, 200);
  assert.equal(auditWhileSensitiveScopesAreOff.body.logs.some((log) => ["view_biomarkers", "view_medical_notes"].includes(log.action)), false);
  assert.equal(auditWhileSensitiveScopesAreOff.body.logs.some((log) => log.action === "invite_created"), true);

  const legacyAudit = await athleteClient.get("/api/coach/athlete-access-audit");
  assert.equal(legacyAudit.body.logs.some((log) => log.action === "view_medical_notes" && !log.details?.auditVersion), false);

  const blockedNotes = await coachClient.put(`/api/coach/athletes/${athlete.user.id}/notes`).send({ notes: "not allowed" });
  assert.equal(blockedNotes.status, 403);

  const enabled = await athleteClient.patch(`/api/coach/athlete-links/${linkId}/permissions`).send({
    permissions: { performance: true, nutrition: true, biomarkers: true, medicalNotes: true },
  });
  assert.equal(enabled.status, 200);

  const fullPerformance = await coachClient.get(`/api/coach/athletes/${athlete.user.id}/performance`);
  assert.equal(fullPerformance.status, 200);
  assert.equal(fullPerformance.body.biomarkers.length, 1);
  assert.ok(Array.isArray(fullPerformance.body.nutrition));
  assert.equal(fullPerformance.body.athlete.profile.medicalNotes, "private medical context");

  const viewId = `coach-view-${unique}`;
  const firstAuditedView = await request(app)
    .get(`/api/coach/athletes/${athlete.user.id}/performance`)
    .set("Authorization", `Bearer ${coach.token}`)
    .set("X-Coach-View-Id", viewId);
  const repeatedAuditedView = await request(app)
    .get(`/api/coach/athletes/${athlete.user.id}/performance`)
    .set("Authorization", `Bearer ${coach.token}`)
    .set("X-Coach-View-Id", viewId);
  assert.equal(firstAuditedView.status, 200);
  assert.equal(repeatedAuditedView.status, 200);
  const auditAfterRepeatedView = await athleteClient.get("/api/coach/athlete-access-audit");
  assert.equal(auditAfterRepeatedView.body.logs.filter((log) => log.details?.auditKey?.endsWith(`view_biomarkers:${viewId}`)).length, 1);
  assert.equal(auditAfterRepeatedView.body.logs.filter((log) => log.details?.auditKey?.endsWith(`view_medical_notes:${viewId}`)).length, 1);

  const accessAudit = await athleteClient.get("/api/coach/athlete-access-audit");
  assert.equal(accessAudit.status, 200);
  assert.ok(accessAudit.body.logs.length >= 2);
  assert.ok(accessAudit.body.logs.some((log) => log.action === "view_biomarkers"));
  assert.ok(accessAudit.body.logs.some((log) => log.action === "view_medical_notes"));
  assert.equal(accessAudit.body.logs[0].coach.name, coach.user.name);

  const notesUpdate = await coachClient.put(`/api/coach/athletes/${athlete.user.id}/notes`).send({ notes: "shared note" });
  assert.equal(notesUpdate.status, 200);

  const biomarkerOnly = await athleteClient.patch(`/api/coach/athlete-links/${linkId}/permissions`).send({
    permissions: { performance: true, nutrition: false, biomarkers: false, medicalNotes: true },
  });
  assert.equal(biomarkerOnly.status, 200);
  const medicalOnlyPerformance = await coachClient.get(`/api/coach/athletes/${athlete.user.id}/performance`);
  assert.equal(Object.hasOwn(medicalOnlyPerformance.body, "biomarkers"), false);
  assert.equal(Object.hasOwn(medicalOnlyPerformance.body, "nutrition"), false);
  assert.equal(medicalOnlyPerformance.body.athlete.profile.medicalNotes, "private medical context");
  assert.equal(medicalOnlyPerformance.body.athlete.profile.coachNotes, "shared note");

  const athleteRevoked = await athleteClient.post(`/api/coach/athlete-links/${linkId}/revoke`);
  assert.equal(athleteRevoked.status, 200);
  const revokedPerformance = await coachClient.get(`/api/coach/athletes/${athlete.user.id}/performance`);
  assert.equal(revokedPerformance.status, 403);

  const secondInvite = await coachClient.post("/api/coach/invites").send({
    athleteEmail: athlete.user.email,
    permissions: { performance: true, biomarkers: false, medicalNotes: false },
  });
  assert.equal(secondInvite.status, 201);
  const secondCode = secondInvite.body.invite.inviteCode;
  const secondLinkId = secondInvite.body.invite.id;
  const secondAccepted = await athleteClient.post(`/api/coach/invites/${secondCode}/respond`).send({ decision: "accept" });
  assert.equal(secondAccepted.status, 200);

  const coachRevoked = await coachClient.post(`/api/coach/links/${secondLinkId}/revoke`);
  assert.equal(coachRevoked.status, 200);
  const coachRevokedPerformance = await coachClient.get(`/api/coach/athletes/${athlete.user.id}/performance`);
  assert.equal(coachRevokedPerformance.status, 403);

  const revokedLinks = await coachClient.get("/api/coach/links");
  const revokedLink = revokedLinks.body.links.find((link) => link.id === secondLinkId);
  assert.equal(Object.hasOwn(revokedLink, "athlete"), false);
});

test("fresh athlete receives consistent not-enough-data state", async () => {
  const unique = Date.now();
  const athlete = await register("Fresh Athlete", `fresh-${unique}@example.com`, "athlete");
  const client = asUser(athlete.token);

  const dashboard = await client.get("/api/dashboard/athlete");
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.body.metrics.status, "not_enough_data");
  assert.equal(dashboard.body.metrics.readinessScore, null);
  assert.equal(dashboard.body.metrics.recoveryScore, null);
  assert.equal(dashboard.body.metrics.bodyBatteryScore, null);
  assert.equal(dashboard.body.metrics.trainingLoad, null);
  assert.match(dashboard.body.aiInsights[0], /Not enough data/);
  assert.match(dashboard.body.aiDisclaimer, /medical diagnosis/i);
  assert.equal(dashboard.body.macroPlan.dailyTargets.calories, null);
  assert.doesNotMatch(JSON.stringify(dashboard.body.macroPlan.aiAdvice), /2500/);

  const reports = await client.get("/api/reports/weekly");
  assert.equal(reports.status, 200);
  assert.equal(reports.body.reports[0].performanceScore, null);
  assert.equal(reports.body.trends.todayVsYesterday.performanceScore.current, null);
  assert.match(reports.body.reports[0].performanceExplanation, /Not enough data/);

  const notifications = await client.get("/api/dashboard/notifications");
  assert.equal(notifications.status, 200);
  assert.equal(notifications.body[0].id, "not_enough_data");
  assert.doesNotMatch(JSON.stringify(notifications.body), /All Good|Prioritize recovery/);
});

test("readiness, recovery, body battery, and alerts use the same live signal", async () => {
  const unique = Date.now();
  const athlete = await register("Signal Athlete", `signal-${unique}@example.com`, "athlete");
  const client = asUser(athlete.token);

  const workout = await client.post("/api/workouts").send({
    focus: "Easy run",
    sets: 1,
    reps: 1,
    durationMinutes: 45,
    intensity: "Low",
  });
  assert.equal(workout.status, 201);
  const sleep = await client.post("/api/sleep").send({ hours: 8, note: "Regression fixture" });
  assert.equal(sleep.status, 201);

  const dashboard = await client.get("/api/dashboard/athlete");
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.body.readinessScore, dashboard.body.metrics.readinessScore);
  assert.equal(dashboard.body.metrics.recoveryScore, dashboard.body.metrics.readinessScore);
  assert.equal(dashboard.body.metrics.bodyBatteryScore, null);
  assert.doesNotMatch(JSON.stringify(dashboard.body.aiInsights), /bloodwork|lab results/i);

  const notifications = await client.get("/api/dashboard/notifications");
  assert.equal(notifications.status, 200);
  const titles = notifications.body.map((notification) => notification.title);
  assert.equal(titles.includes("All Good") && titles.includes("Prioritize recovery"), false);
  const recoveryNotification = notifications.body.find((notification) => notification.id === "recovery_priority");
  if (recoveryNotification) {
    assert.match(recoveryNotification.message, new RegExp(`Readiness is ${dashboard.body.metrics.readinessScore}/100`));
  }

  const reports = await client.get("/api/reports/weekly");
  assert.equal(reports.status, 200);
  assert.equal(reports.body.reports[0].performanceScore, dashboard.body.metrics.readinessScore);
  assert.equal(reports.body.trends.todayVsYesterday.performanceScore.current, dashboard.body.metrics.readinessScore);
});

test("one email remains one account while athlete and coach workspaces are switchable", async () => {
  const unique = Date.now();
  const email = `dual-role-${unique}@example.com`;
  const password = "password123";
  const athleteRegistration = await request(app).post("/api/auth/register").send({
    name: "Dual Workspace User",
    email,
    password,
    role: "athlete",
  });
  assert.equal(athleteRegistration.status, 201);
  assert.deepEqual(athleteRegistration.body.user.roles, ["athlete"]);

  const coachRegistration = await request(app).post("/api/auth/register").send({
    name: "Dual Workspace User",
    email,
    password,
    role: "coach",
  });
  assert.equal(coachRegistration.status, 200);
  assert.equal(coachRegistration.body.user.id, athleteRegistration.body.user.id);
  assert.deepEqual(coachRegistration.body.user.roles.sort(), ["athlete", "coach"]);
  assert.equal(coachRegistration.body.user.role, "coach");

  const athleteLogin = await request(app).post("/api/auth/login").send({ email, password, role: "athlete" });
  const coachLogin = await request(app).post("/api/auth/login").send({ email, password, role: "coach" });
  assert.equal(athleteLogin.status, 200);
  assert.equal(coachLogin.status, 200);
  assert.equal(athleteLogin.body.user.id, coachLogin.body.user.id);
  assert.equal(athleteLogin.body.user.role, "athlete");
  assert.equal(coachLogin.body.user.role, "coach");

  const coachClient = asUser(coachLogin.body.token);
  const coachRoster = await coachClient.get("/api/coach/athletes");
  assert.equal(coachRoster.status, 200);
  assert.deepEqual(coachRoster.body.athletes, []);
});

test("a coach can invite a new email and the registered athlete can accept performance-only access", async () => {
  const unique = Date.now();
  const coach = await register("Personal Gmail Coach", `coach.personal.${unique}@gmail.com`, "coach");
  const coachClient = asUser(coach.token);
  const invitedEmail = `athlete.college.${unique}@college.example.edu`;

  const createdInvite = await coachClient.post("/api/coach/invites").send({
    athleteEmail: invitedEmail,
    permissions: { performance: true, nutrition: false, biomarkers: false, medicalNotes: false },
  });
  assert.equal(createdInvite.status, 201);
  assert.equal(createdInvite.body.emailDelivery.status, "sent");
  assert.equal(createdInvite.body.invite.invitedEmail, invitedEmail);
  assert.equal(Object.hasOwn(createdInvite.body.invite, "athlete"), false);
  assert.equal(createdInvite.body.invite.requestedPermissions.performance, true);
  assert.equal(createdInvite.body.invite.requestedPermissions.nutrition, false);

  const inviteCode = createdInvite.body.invite.inviteCode;
  const publicInvite = await request(app).get(`/api/coach/invites/${inviteCode}`);
  assert.equal(publicInvite.status, 200);
  assert.equal(publicInvite.body.invite.coach.email, coach.user.email);
  assert.equal(publicInvite.body.invite.invitedEmail, invitedEmail);

  const pendingLinks = await coachClient.get("/api/coach/links");
  assert.equal(pendingLinks.status, 200);
  assert.equal(pendingLinks.body.links[0].invitedEmail, invitedEmail);
  assert.equal(pendingLinks.body.links[0].status, "pending");

  const athlete = await register("College Athlete", invitedEmail, "athlete");
  const athleteClient = asUser(athlete.token);
  const accepted = await athleteClient.post(`/api/coach/invites/${inviteCode}/respond`).send({
    decision: "accept",
    permissions: { performance: true, nutrition: true, biomarkers: true, medicalNotes: true },
  });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.link.status, "active");
  assert.equal(accepted.body.link.permissions.performance, true);
  assert.equal(accepted.body.link.permissions.nutrition, false);
  assert.equal(accepted.body.link.permissions.biomarkers, false);
  assert.equal(accepted.body.link.permissions.medicalNotes, false);

  const roster = await coachClient.get("/api/coach/athletes");
  assert.equal(roster.status, 200);
  assert.equal(roster.body.athletes.length, 1);
  assert.equal(roster.body.athletes[0].email, invitedEmail);
  assert.deepEqual(roster.body.athletes[0].permissions, {
    performance: true,
    nutrition: false,
    biomarkers: false,
    medicalNotes: false,
  });

  const performance = await coachClient.get(`/api/coach/athletes/${athlete.user.id}/performance`);
  assert.equal(performance.status, 200);
  assert.ok(Array.isArray(performance.body.workouts));
  assert.equal(Object.hasOwn(performance.body, "nutrition"), false);
  assert.equal(Object.hasOwn(performance.body, "biomarkers"), false);
  assert.equal(Object.hasOwn(performance.body.athlete.profile, "medicalNotes"), false);

  const duplicateInvite = await coachClient.post("/api/coach/invites").send({ athleteEmail: invitedEmail });
  assert.equal(duplicateInvite.status, 409);
});

test("legacy plaintext pending invite is repairable and remains idempotently acceptable", async () => {
  const unique = Date.now();
  const coach = await register("Legacy Invite Coach", `legacy-coach-${unique}@example.com`, "coach");
  const athlete = await register("Legacy Invite Athlete", `legacy-athlete-${unique}@example.com`, "athlete");
  const coachClient = asUser(coach.token);
  const athleteClient = asUser(athlete.token);
  const created = await coachClient.post("/api/coach/invites").send({ athleteEmail: athlete.user.email });
  assert.equal(created.status, 201);

  const { updateLink } = require("../src/utils/coachAccess");
  const legacyCode = `legacy-${unique}-${"x".repeat(40)}`;
  await updateLink(created.body.id, {
    inviteCode: legacyCode,
    $unset: { inviteCodeHash: 1, inviteCodeCiphertext: 1 },
  });

  const publicInvite = await request(app).get(`/api/coach/invites/${legacyCode}`);
  assert.equal(publicInvite.status, 200);
  const accepted = await athleteClient.post(`/api/coach/invites/${legacyCode}/respond`).send({ decision: "accept" });
  assert.equal(accepted.status, 200);
  const repeated = await athleteClient.post(`/api/coach/invites/${legacyCode}/respond`).send({ decision: "accept" });
  assert.equal(repeated.status, 200);
  assert.equal(repeated.body.link.status, "active");
});

test("pending invite lookup corruption preserves the already-shared code", async () => {
  const unique = Date.now();
  const coach = await register("Invite Repair Coach", `repair-coach-${unique}@example.com`, "coach");
  const athlete = await register("Invite Repair Athlete", `repair-athlete-${unique}@example.com`, "athlete");
  const client = asUser(coach.token);
  const athleteClient = asUser(athlete.token);
  const { buildInviteLookupFields, updateLink } = require("../src/utils/coachAccess");

  const mismatched = await client.post("/api/coach/invites").send({ athleteEmail: athlete.user.email });
  const oldCode = mismatched.body.invite.inviteCode;
  const other = await client.post("/api/coach/invites").send({ athleteEmail: `other-${unique}@example.com` });
  const codeB = other.body.invite.inviteCode;
  const codeAFields = buildInviteLookupFields(oldCode);
  const codeBFields = buildInviteLookupFields(codeB);
  await updateLink(mismatched.body.id, {
    inviteCodeHash: codeAFields.inviteCodeHash,
    inviteCodeCiphertext: codeBFields.inviteCodeCiphertext,
  });

  const reused = await client.post("/api/coach/invites").send({ athleteEmail: athlete.user.email });
  assert.equal(reused.status, 201);
  const repairedCodeFromCreate = reused.body.invite.inviteCode;
  // Hash/ciphertext mismatch with no legacy plaintext is ambiguous
  // corruption: rotate to a fresh code rather than trusting either field.
  assert.notEqual(repairedCodeFromCreate, oldCode);
  assert.notEqual(repairedCodeFromCreate, codeB);
  const repairedLinks = await client.get("/api/coach/links");
  const repaired = repairedLinks.body.pending.find((link) => link.id === mismatched.body.id);
  assert.ok(repaired?.inviteUrl);
  const repairedCode = new URL(repaired.inviteUrl).searchParams.get("code");
  assert.ok(repairedCode);
  assert.equal(repairedCode, repairedCodeFromCreate);
  assert.equal((await request(app).get(`/api/coach/invites/${oldCode}`)).status, 404);
  assert.equal((await request(app).get(`/api/coach/invites/${repairedCode}`)).status, 200);

  const accepted = await athleteClient.post(`/api/coach/invites/${repairedCode}/respond`).send({ decision: "accept" });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.link.status, "active");

  const undecryptable = await client.post("/api/coach/invites").send({ athleteEmail: `broken-${unique}@example.com` });
  await updateLink(undecryptable.body.id, {
    inviteCodeHash: buildInviteLookupFields(undecryptable.body.invite.inviteCode).inviteCodeHash,
    inviteCodeCiphertext: "not-a-valid-ciphertext",
  });
  const afterBrokenCipher = await client.get("/api/coach/links");
  const brokenRepair = afterBrokenCipher.body.pending.find((link) => link.id === undecryptable.body.id);
  assert.ok(brokenRepair?.inviteUrl);
  const rotatedCode = new URL(brokenRepair.inviteUrl).searchParams.get("code");
  assert.notEqual(rotatedCode, undecryptable.body.invite.inviteCode);
  assert.equal((await request(app).get(`/api/coach/invites/${rotatedCode}`)).status, 200);

  const plaintextOnly = await client.post("/api/coach/invites").send({ athleteEmail: `plaintext-${unique}@example.com` });
  const plaintextCode = plaintextOnly.body.invite.inviteCode;
  await updateLink(plaintextOnly.body.id, {
    inviteCode: plaintextCode,
    $unset: { inviteCodeHash: 1, inviteCodeCiphertext: 1 },
  });
  const afterPlaintext = await client.get("/api/coach/links");
  const plaintextRepair = afterPlaintext.body.pending.find((link) => link.id === plaintextOnly.body.id);
  assert.ok(plaintextRepair?.inviteUrl);
  assert.equal(new URL(plaintextRepair.inviteUrl).searchParams.get("code"), plaintextCode);
  assert.equal((await request(app).get(`/api/coach/invites/${plaintextCode}`)).status, 200);
});

test("saved pending invites can be resent and delivery failure never hides persistence", async () => {
  const unique = Date.now();
  const coach = await register("Invite Lifecycle Coach", `lifecycle-coach-${unique}@example.com`, "coach");
  const coachClient = asUser(coach.token);
  const invitedEmail = `lifecycle-athlete-${unique}@example.com`;

  const created = await coachClient.post("/api/coach/invites").send({
    athleteEmail: invitedEmail,
    permissions: { performance: true, nutrition: false, biomarkers: false, medicalNotes: false },
  });
  assert.equal(created.status, 201);
  const linkId = created.body.invite.id;
  const originalCode = created.body.invite.inviteCode;

  const resent = await coachClient.post(`/api/coach/links/${linkId}/resend`);
  assert.equal(resent.status, 200);
  assert.equal(resent.body.emailDelivery.status, "sent");
  assert.equal(resent.body.invite.inviteCode, originalCode);

  process.env.INVITE_EMAIL_TEST_MODE = "0";
  const failureEmail = `delivery-failure-${unique}@example.com`;
  const savedDespiteFailure = await coachClient.post("/api/coach/invites").send({ athleteEmail: failureEmail });
  assert.equal(savedDespiteFailure.status, 201);
  assert.equal(savedDespiteFailure.body.emailSent, false);
  assert.ok(savedDespiteFailure.body.reason);
  assert.equal(savedDespiteFailure.body.emailDelivery.status, "not_configured");
  assert.match(savedDespiteFailure.body.invite.inviteUrl, /\/coach-consent\?code=/);
  const links = await coachClient.get("/api/coach/links");
  assert.equal(links.status, 200);
  assert.equal(links.body.links.some((link) => link.invitedEmail === failureEmail && link.status === "pending"), true);
  process.env.INVITE_EMAIL_TEST_MODE = "1";
});

test("creation-displayed invite code matches pending list and stays valid signed out", async () => {
  const unique = Date.now();
  const coach = await register("Invite Display Coach", `display-coach-${unique}@example.com`, "coach");
  const client = asUser(coach.token);
  const invitedEmail = `display-athlete-${unique}@example.com`;

  const created = await client.post("/api/coach/invites").send({
    athleteEmail: invitedEmail,
    permissions: { performance: true, nutrition: false, biomarkers: false, medicalNotes: false },
  });
  assert.equal(created.status, 201);
  const creationCode = new URL(created.body.inviteUrl).searchParams.get("code");
  assert.ok(creationCode);
  assert.equal(created.body.invite.inviteCode, creationCode);

  const links = await client.get("/api/coach/links");
  const pending = links.body.pending.find((link) => link.id === created.body.id);
  assert.equal(new URL(pending.inviteUrl).searchParams.get("code"), creationCode);

  const duplicate = await client.post("/api/coach/invites").send({ athleteEmail: invitedEmail });
  assert.equal(new URL(duplicate.body.inviteUrl).searchParams.get("code"), creationCode);

  const publicInvite = await request(app).get(`/api/coach/invites/${creationCode}`);
  assert.equal(publicInvite.status, 200);
  assert.equal(publicInvite.body.invite.invitedEmail, invitedEmail);
});

test("invite duplicate and revoked recovery keep a visible pending link", async () => {
  const unique = Date.now();
  const coach = await register("Invite Recovery Coach", `recovery-coach-${unique}@example.com`, "coach");
  const client = asUser(coach.token);
  const invitedEmail = `recovery-athlete-${unique}@example.com`;

  const first = await client.post("/api/coach/invites").send({ athleteEmail: invitedEmail });
  assert.equal(first.status, 201);
  assert.equal(first.body.status, "pending");
  assert.equal(first.body.email, invitedEmail);
  assert.match(first.body.inviteUrl, /\/coach-consent\?code=/);

  const duplicate = await client.post("/api/coach/invites").send({ athleteEmail: invitedEmail.toUpperCase() });
  assert.equal(duplicate.status, 201);
  assert.equal(duplicate.body.id, first.body.id);
  assert.equal(duplicate.body.inviteUrl, first.body.inviteUrl);

  const revoked = await client.post(`/api/coach/links/${first.body.id}/revoke`);
  assert.equal(revoked.status, 200);
  const reinvite = await client.post("/api/coach/invites").send({ athleteEmail: invitedEmail });
  assert.equal(reinvite.status, 201);
  assert.equal(reinvite.body.status, "pending");
  assert.notEqual(reinvite.body.inviteUrl, first.body.inviteUrl);

  const links = await client.get("/api/coach/links");
  assert.equal(links.status, 200);
  assert.match(links.headers["cache-control"], /no-store/);
  assert.equal(links.body.pending.some((link) => link.invitedEmail === invitedEmail), true);
  assert.equal(links.body.pending[0].status, "pending");
});

test("concurrent invite submissions reuse one normalized pending link", async () => {
  const unique = Date.now();
  const coach = await register("Concurrent Invite Coach", `concurrent-coach-${unique}@example.com`, "coach");
  const client = asUser(coach.token);
  const invitedEmail = `concurrent-athlete-${unique}@example.com`;

  const responses = await Promise.all([
    client.post("/api/coach/invites").send({
      athleteEmail: invitedEmail,
      permissions: { performance: true, nutrition: false, biomarkers: false, medicalNotes: false },
    }),
    client.post("/api/coach/invites").send({
      athleteEmail: ` ${invitedEmail.toUpperCase()} `,
      permissions: { performance: true, nutrition: true, biomarkers: false, medicalNotes: false },
    }),
  ]);

  assert.equal(responses[0].status, 201);
  assert.equal(responses[1].status, 201);
  assert.equal(responses[0].body.invite.id, responses[1].body.invite.id);
  assert.equal(responses[0].body.invite.inviteUrl, responses[1].body.invite.inviteUrl);

  const links = await client.get("/api/coach/links");
  assert.equal(links.status, 200);
  const matchingPending = links.body.pending.filter((link) => link.invitedEmail === invitedEmail);
  assert.equal(matchingPending.length, 1);
});

test("email identity is normalized across registration, login, and workspace switching", async () => {
  const unique = Date.now();
  const mixedEmail = `Case.User-${unique}@Example.com`;
  const athlete = await register("Case Account", mixedEmail, "athlete");
  const lowerLogin = await request(app).post("/api/auth/login").send({
    email: `  ${mixedEmail.toLowerCase()}  `,
    password: "password123",
    role: "athlete",
  });
  assert.equal(lowerLogin.status, 200);
  assert.equal(lowerLogin.body.user.email, mixedEmail.toLowerCase());

  const coachWorkspace = await request(app).post("/api/auth/register").send({
    name: "Case Account",
    email: mixedEmail.toUpperCase(),
    password: "password123",
    role: "coach",
  });
  assert.equal(coachWorkspace.status, 200);
  assert.deepEqual(coachWorkspace.body.user.roles.sort(), ["athlete", "coach"]);

  const switched = await asUser(athlete.token).post("/api/auth/switch-role").send({ role: "coach" });
  assert.equal(switched.status, 200);
  assert.equal(switched.body.user.role, "coach");

  // A token issued before the coach workspace existed stays athlete-only.
  const staleTokenRoster = await asUser(athlete.token).get("/api/coach/athletes");
  assert.equal(staleTokenRoster.status, 403);

  // A fresh dual-role athlete session carries both entitled workspaces, so
  // opening the coach workspace works immediately while switch-role
  // refreshes the active role (no dead switch button on cold starts).
  const dualLogin = await request(app).post("/api/auth/login").send({
    email: mixedEmail.toLowerCase(),
    password: "password123",
    role: "athlete",
  });
  assert.equal(dualLogin.status, 200);
  assert.deepEqual(dualLogin.body.user.roles.sort(), ["athlete", "coach"]);
  const immediateRoster = await asUser(dualLogin.body.token).get("/api/coach/athletes");
  assert.equal(immediateRoster.status, 200);
});

test("invites default to performance-only consent", async () => {
  const unique = Date.now();
  const coach = await register("Default Scope Coach", `default-scope-coach-${unique}@example.com`, "coach");
  const response = await asUser(coach.token).post("/api/coach/invites").send({
    athleteEmail: `default-scope-athlete-${unique}@example.com`,
  });

  assert.equal(response.status, 201);
  assert.deepEqual(response.body.invite.requestedPermissions, {
    performance: true,
    nutrition: false,
    biomarkers: false,
    medicalNotes: false,
  });
  assert.deepEqual(response.body.invite.permissions, response.body.invite.requestedPermissions);
});

test("coach-assigned goals are visible, updateable by the athlete, and scoped", async () => {
  const unique = Date.now();
  const coach = await register("Goal Coach", `goal-coach-${unique}@example.com`, "coach");
  const athlete = await register("Goal Athlete", `goal-athlete-${unique}@example.com`, "athlete");
  const coachClient = asUser(coach.token);
  const athleteClient = asUser(athlete.token);
  const invite = await coachClient.post("/api/coach/invites").send({
    athleteEmail: athlete.user.email,
    permissions: { performance: true, nutrition: false, biomarkers: false, medicalNotes: false },
  });
  const linkId = invite.body.id;
  const accepted = await athleteClient.post(`/api/coach/invites/${invite.body.invite.inviteCode}/respond`).send({ decision: "accept" });
  assert.equal(accepted.status, 200);

  const created = await coachClient.post(`/api/coach/athletes/${athlete.user.id}/goals`).send({
    title: "Weekly strength target",
    category: "strength",
    targetValue: 100,
    currentValue: 0,
    unit: "kg",
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.source, "coach");

  const athleteGoals = await athleteClient.get("/api/goals");
  const assigned = athleteGoals.body.goals.find((goal) => goal.id === created.body.id);
  assert.equal(assigned.source, "coach");
  assert.equal(assigned.isActive, true);

  const progress = await athleteClient.put(`/api/goals/${created.body.id}/progress`).send({ currentValue: 40 });
  assert.equal(progress.status, 200);
  assert.equal(progress.body.currentValue, 40);

  const coachPerformance = await coachClient.get(`/api/coach/athletes/${athlete.user.id}/performance`);
  assert.equal(coachPerformance.body.goals[0].currentValue, 40);

  const otherCoach = await register("Other Goal Coach", `other-goal-coach-${unique}@example.com`, "coach");
  const unauthorized = await asUser(otherCoach.token).post(`/api/coach/athletes/${athlete.user.id}/goals`).send({
    title: "Unauthorized goal",
    category: "strength",
    targetValue: 10,
    unit: "kg",
  });
  assert.equal(unauthorized.status, 403);

  await coachClient.post(`/api/coach/links/${linkId}/revoke`);
  const revokedProgress = await coachClient.get(`/api/coach/athletes/${athlete.user.id}/performance`);
  assert.equal(revokedProgress.status, 403);
});

test("expired pending invites are removed from the live pending list", async () => {
  const unique = Date.now();
  const coach = await register("Expiry Coach", `expiry-coach-${unique}@example.com`, "coach");
  const coachClient = asUser(coach.token);
  const created = await coachClient.post("/api/coach/invites").send({ athleteEmail: `expiry-athlete-${unique}@example.com` });
  assert.equal(created.status, 201);

  const { updateLink } = require("../src/utils/coachAccess");
  await updateLink(created.body.id, { inviteExpiresAt: new Date(Date.now() - 1000) });
  const links = await coachClient.get("/api/coach/links");
  assert.equal(links.status, 200);
  assert.equal(links.body.pending.some((link) => link.id === created.body.id), false);
  assert.equal(links.body.revoked.some((link) => link.id === created.body.id), true);
});

test("nutrition, profile, and goal data stay validated and scoped to the saved athlete", async () => {
  const unique = Date.now();
  const athlete = await register("Data Integrity Athlete", `data-${unique}@example.com`, "athlete");
  const client = asUser(athlete.token);

  const profile = await client.get("/api/profile/me");
  assert.equal(profile.status, 200);
  assert.equal(profile.body.macroPlan.hasEnoughProfileData, false);

  const savedProfile = await client.put("/api/profile/me").send({
    name: "Data Integrity Athlete",
    profile: { sport: "Cycling", age: 29, weight: 74, height: 178 },
  });
  assert.equal(savedProfile.status, 200);
  assert.equal(savedProfile.body.user.profile.sport, "Cycling");
  assert.equal(savedProfile.body.macroPlan.hasEnoughProfileData, true);
  assert.ok(savedProfile.body.macroPlan.bmi);

  const junkMeal = await client.post("/api/nutrition").send({
    mealName: "asdf",
    calories: 500,
    protein: 30,
    carbs: 40,
    fats: 15,
  });
  assert.equal(junkMeal.status, 400);

  const meal = await client.post("/api/nutrition").send({
    mealName: "Post-run bowl",
    calories: 1000,
    protein: 10,
    carbs: 10,
    fats: 10,
  });
  assert.equal(meal.status, 201);
  assert.equal(meal.body.warnings.length, 1);

  const persistedMeals = await client.get("/api/nutrition");
  assert.equal(persistedMeals.status, 200);
  assert.equal(persistedMeals.body.some((entry) => entry.id === meal.body.id), true);

  const editedMeal = await client.put(`/api/nutrition/${meal.body.id}`).send({
    mealName: "Edited post-run bowl",
    calories: 500,
    protein: 30,
    carbs: 40,
    fats: 15,
  });
  assert.equal(editedMeal.status, 200);
  assert.equal(editedMeal.body.mealName, "Edited post-run bowl");

  const nutritionSummary = await client.get("/api/nutrition/summary");
  assert.equal(nutritionSummary.status, 200);
  assert.equal(nutritionSummary.body.today.calories, 415); // macro-derived: 30P/40C/15F, not drifted stored 500

  const dashboard = await client.get("/api/dashboard/athlete");
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.body.dailyStats.calories.today, nutritionSummary.body.today.calories);

  const otherAthlete = await register("Other Nutrition Athlete", `other-nutrition-${unique}@example.com`, "athlete");
  const otherClient = asUser(otherAthlete.token);
  const unauthorizedUpdate = await otherClient.put(`/api/nutrition/${meal.body.id}`).send({ calories: 600 });
  assert.equal(unauthorizedUpdate.status, 404);
  const deletedMeal = await client.delete(`/api/nutrition/${meal.body.id}`);
  assert.equal(deletedMeal.status, 200);
  const emptyNutritionSummary = await client.get("/api/nutrition/summary");
  assert.equal(emptyNutritionSummary.body.today.calories, 0);

  const activeGoal = await client.post("/api/goals").send({
    title: "Build strength",
    category: "strength",
    targetValue: 100,
    currentValue: 25,
    unit: "kg",
  });
  assert.equal(activeGoal.status, 201);

  const completedGoal = await client.post("/api/goals").send({
    title: "Completed block",
    category: "strength",
    targetValue: 100,
    currentValue: 100,
    unit: "kg",
  });
  assert.equal(completedGoal.status, 201);

  const goalList = await client.get("/api/goals");
  assert.equal(goalList.status, 200);
  const active = goalList.body.goals.find((goal) => goal.id === activeGoal.body.id);
  const completed = goalList.body.goals.find((goal) => goal.id === completedGoal.body.id);
  assert.equal(active.isActive, true);
  assert.equal(completed.isActive, false);
});

test("password reset rotates credentials and privacy export/delete are scoped", async () => {
  const unique = Date.now();
  const email = `privacy-${unique}@example.com`;
  const athlete = await register("Privacy Athlete", email, "athlete");
  const client = asUser(athlete.token);

  const workout = await client.post("/api/workouts").send({
    focus: "Privacy test session",
    sets: 3,
    reps: 8,
    durationMinutes: 30,
    loggedAt: new Date().toISOString(),
  });
  assert.equal(workout.status, 201);

  const exported = await client.get("/api/profile/me/export");
  assert.equal(exported.status, 200);
  assert.equal(exported.body.account.email, email);
  assert.equal(exported.body.records.workouts.length, 1);
  assert.ok(Array.isArray(exported.body.coachConsentHistory));

  const resetRequest = await request(app).post("/api/auth/password-reset/request").send({ email });
  assert.equal(resetRequest.status, 202);
  assert.ok(resetRequest.body.resetToken);
  const resetConfirm = await request(app).post("/api/auth/password-reset/confirm").send({
    token: resetRequest.body.resetToken,
    password: "new-password-456",
  });
  assert.equal(resetConfirm.status, 200);
  const login = await request(app).post("/api/auth/login").send({ email, password: "new-password-456", role: "athlete" });
  assert.equal(login.status, 200);

  const deleted = await client.delete("/api/profile/me").send({ confirmation: "DELETE" });
  assert.equal(deleted.status, 204);
  const missing = await client.get("/api/profile/me");
  assert.equal(missing.status, 404);
});
