process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "demo-test-secret";
process.env.MONGODB_URI = "";

const assert = require("node:assert/strict");
const test = require("node:test");
const request = require("supertest");
const app = require("../src/app");

function client(token) {
  const call = (method, path) => request(app)[method](path).set("Authorization", `Bearer ${token}`);
  return {
    get: (path) => call("get", path),
    post: (path) => call("post", path),
    put: (path) => call("put", path),
    delete: (path) => call("delete", path),
  };
}

test("demo athlete and coach are rich, read-only and reset-safe", async () => {
  const athleteDemo = await request(app).post("/api/auth/demo").send({ role: "athlete" });
  assert.equal(athleteDemo.status, 200);
  assert.equal(athleteDemo.body.user.isDemo, true);
  assert.match(athleteDemo.body.user.name, /Demo Athlete/);
  const athlete = client(athleteDemo.body.token);

  const dashboard = await athlete.get("/api/dashboard/athlete");
  assert.equal(dashboard.status, 200);
  assert.notEqual(dashboard.body.metrics.status, "not_enough_data");
  assert.equal(typeof dashboard.body.metrics.readinessScore, "number");
  assert.ok(dashboard.body.goals.length >= 4);
  assert.ok(dashboard.body.workouts.length >= 1);
  assert.ok(dashboard.body.nutritionLogs.length >= 3);
  assert.ok(dashboard.body.runningSessions.length >= 1);
  assert.ok(dashboard.body.sleepLogs.length >= 1);
  assert.ok(dashboard.body.macroPlan.hasEnoughProfileData);

  const [nutrition, workouts, running, sleep, goals, biomarkers, reports] = await Promise.all([
    athlete.get("/api/nutrition"),
    athlete.get("/api/workouts"),
    athlete.get("/api/running"),
    athlete.get("/api/sleep"),
    athlete.get("/api/goals"),
    athlete.get("/api/biomarkers"),
    athlete.get("/api/reports/weekly"),
  ]);
  assert.ok(nutrition.body.length >= 42);
  assert.ok(workouts.body.length >= 8);
  for (const workout of workouts.body) {
    const sets = workout.exercises.reduce((sum, e) => sum + e.sets, 0);
    const setWeight = workout.exercises.reduce((sum, e) => sum + e.sets * e.weightLifted, 0);
    assert.equal(workout.averageSetWeightKg, Math.round((setWeight / sets) * 100) / 100);
  }
  const workoutSummary = await athlete.get("/api/workouts/summary");
  const latestWorkout = [...workouts.body].sort((a, b) => new Date(b.loggedAt) - new Date(a.loggedAt))[0];
  assert.equal(workoutSummary.body.today.avgSetWeightKg, latestWorkout.averageSetWeightKg);
  assert.ok(running.body.length >= 8);
  for (const run of running.body) {
    const [mins, secs] = run.pace.split(":").map(Number);
    const paceSeconds = mins * 60 + secs;
    // Duration must derive the stored pace (no whole-minute rounding drift).
    assert.ok(Math.abs(run.durationMinutes * 60 - run.distanceKm * paceSeconds) < 1, `pace/duration mismatch ${JSON.stringify(run)}`);
  }
  // Goal progress reconciles with the seeded logs.
  const demoGoals = goals.body.goals;
  const proteinGoal = demoGoals.find((goal) => goal.category === "protein");
  const proteinByDay = new Map();
  for (const meal of nutrition.body) {
    const day = new Date(meal.loggedAt).toISOString().slice(0, 10);
    proteinByDay.set(day, (proteinByDay.get(day) || 0) + meal.protein);
  }
  const avgProtein = Math.round(([...proteinByDay.values()].reduce((a, b) => a + b, 0) / proteinByDay.size) * 10) / 10;
  assert.equal(proteinGoal.currentValue, avgProtein);
  const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const rollingStart = new Date(`${istToday}T00:00:00+05:30`).getTime() - 6 * 24 * 60 * 60 * 1000;
  const gymGoal = demoGoals.find((goal) => goal.category === "gym");
  assert.equal(gymGoal.currentValue, workouts.body.filter((w) => new Date(w.loggedAt).getTime() >= rollingStart).length);
  const runningGoal = demoGoals.find((goal) => goal.category === "running");
  const runningKm7d = Math.round(running.body.filter((r) => new Date(r.loggedAt).getTime() >= rollingStart).reduce((sum, r) => sum + r.distanceKm, 0) * 10) / 10;
  assert.equal(runningGoal.currentValue, runningKm7d);
  const strengthGoal = demoGoals.find((goal) => goal.category === "strength");
  const bestDeadlift = Math.max(...workouts.body.flatMap((w) => w.exercises.filter((e) => e.name === "Deadlift").map((e) => e.weightLifted)));
  assert.equal(strengthGoal.currentValue, bestDeadlift);
  assert.ok(demoGoals.every((goal) => goal.isActive === true));
  assert.ok(dashboard.body.goals.every((goal) => typeof goal.isActive === "boolean"));
  assert.equal(
    dashboard.body.goals.filter((goal) => goal.isActive).length,
    demoGoals.filter((goal) => goal.isActive).length,
  );
  assert.ok(sleep.body.length >= 14);
  assert.ok(goals.body.goals.length >= 4);
  assert.ok(goals.body.achievements.length >= 2);
  assert.equal(biomarkers.body.length, 2);
  assert.equal(reports.status, 200);

  const profile = await athlete.get("/api/profile/me");
  assert.equal(profile.status, 200);
  assert.equal(profile.body.user.isDemo, true);
  const blockedWrite = await athlete.post("/api/nutrition").send({ mealName: "Should not save", protein: 10, carbs: 10, fats: 5 });
  assert.equal(blockedWrite.status, 403);
  assert.match(blockedWrite.body.message, /read-only/);
  const blockedProfile = await athlete.put("/api/profile/me").send({ profile: { weight: 99 } });
  assert.equal(blockedProfile.status, 403);
  const blockedDelete = await athlete.delete("/api/profile/me").send({ confirmation: "DELETE" });
  assert.equal(blockedDelete.status, 403);

  const coachDemo = await request(app).post("/api/auth/demo").send({ role: "coach" });
  assert.equal(coachDemo.status, 200);
  assert.equal(coachDemo.body.user.isDemo, true);
  const coach = client(coachDemo.body.token);
  const coachDashboard = await coach.get("/api/dashboard/coach");
  assert.equal(coachDashboard.status, 200);
  assert.equal(coachDashboard.body.monitoredAthletes, 3);
  assert.equal(typeof coachDashboard.body.averageCompliance, "number");

  const roster = await coach.get("/api/coach/athletes");
  assert.equal(roster.status, 200);
  assert.equal(roster.body.athletes.length, 3);
  const mainAthlete = roster.body.athletes.find((entry) => entry.email === "demo.athlete@athlytic.demo");
  const maya = roster.body.athletes.find((entry) => entry.email === "demo.maya@athlytic.demo");
  assert.ok(mainAthlete && maya);

  const fullPerformance = await coach.get(`/api/coach/athletes/${mainAthlete.id}/performance`);
  assert.equal(fullPerformance.status, 200);
  assert.ok(fullPerformance.body.workouts.length >= 8);
  assert.ok(fullPerformance.body.workouts.every((w) => w.focus && w.bodyRegion));
  assert.ok(fullPerformance.body.nutrition.length >= 42);
  assert.equal(fullPerformance.body.biomarkers.length, 2);
  assert.match(fullPerformance.body.athlete.profile.medicalNotes, /Demo medical note/);

  const scopedPerformance = await coach.get(`/api/coach/athletes/${maya.id}/performance`);
  assert.equal(scopedPerformance.status, 200);
  assert.ok(Array.isArray(scopedPerformance.body.nutrition));
  assert.equal(Object.hasOwn(scopedPerformance.body, "biomarkers"), false);
  assert.equal(Object.hasOwn(scopedPerformance.body.athlete.profile, "medicalNotes"), false);

  const blockedInvite = await coach.post("/api/coach/invites").send({
    athleteEmail: "someone@example.com",
    permissions: { performance: true },
  });
  assert.equal(blockedInvite.status, 403);

  // Re-entering demo resets the same shared sample set without duplicates.
  const resetDemo = await request(app).post("/api/auth/demo").send({ role: "athlete" });
  assert.equal(resetDemo.status, 200);
  const resetAthlete = client(resetDemo.body.token);
  const resetNutrition = await resetAthlete.get("/api/nutrition");
  const resetBiomarkers = await resetAthlete.get("/api/biomarkers");
  assert.equal(resetNutrition.body.length, nutrition.body.length);
  assert.equal(resetBiomarkers.body.length, 2);

  const blockedRegister = await request(app).post("/api/auth/register").send({
    name: "Takeover",
    email: "demo.athlete@athlytic.demo",
    password: "password123",
    role: "athlete",
  });
  assert.equal(blockedRegister.status, 403);
  const blockedLogin = await request(app).post("/api/auth/login").send({
    email: "demo.coach@athlytic.demo",
    password: "password123",
    role: "coach",
  });
  assert.equal(blockedLogin.status, 403);
});

test("demo switch coach->athlete is repeatable and concurrent-safe", async () => {
  const { deterministicId, withDeterministicIds } = require("../src/utils/demoSeed");
  assert.equal(String(deterministicId("x")), String(deterministicId("x")));
  const records = [{ athleteId: "a" }, { athleteId: "a" }, { athleteId: "b" }];
  const first = withDeterministicIds(records, "nutrition").map((r) => String(r._id));
  const second = withDeterministicIds(records, "nutrition").map((r) => String(r._id));
  assert.deepEqual(first, second);
  assert.equal(new Set(first).size, 3);

  // Simulate rapid coach -> athlete -> coach switching plus simultaneous
  // demo entries; every request must succeed with rich data, no duplicates.
  const entries = await Promise.all([
    request(app).post("/api/auth/demo").send({ role: "coach" }),
    request(app).post("/api/auth/demo").send({ role: "athlete" }),
    request(app).post("/api/auth/demo").send({ role: "coach" }),
    request(app).post("/api/auth/demo").send({ role: "athlete" }),
  ]);
  assert.deepEqual(entries.map((entry) => entry.status), [200, 200, 200, 200]);
  assert.deepEqual(entries.map((entry) => entry.body.user.role), ["coach", "athlete", "coach", "athlete"]);
  const athlete = client(entries[3].body.token);
  const nutrition = await athlete.get("/api/nutrition");
  assert.equal(nutrition.body.length, 42);
  const biomarkers = await athlete.get("/api/biomarkers");
  assert.equal(biomarkers.body.length, 2);
});
