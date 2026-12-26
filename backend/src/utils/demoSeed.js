const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const crypto = require("crypto");
const { isDatabaseConnected } = require("../config/db");
const {
  sampleUsers,
  workouts,
  nutritionLogs,
  runningSessions,
  sleepLogs,
  goals,
  achievements,
  communityPosts,
} = require("../data/sampleData");
const { fallbackBiomarkers } = require("../data/fallbackData");
const User = require("../models/User");
const Workout = require("../models/Workout");
const NutritionLog = require("../models/NutritionLog");
const RunningData = require("../models/RunningData");
const SleepLog = require("../models/SleepLog");
const Goal = require("../models/Goal");
const BiomarkerLog = require("../models/BiomarkerLog");
const Achievement = require("../models/Achievement");
const CommunityPost = require("../models/CommunityPost");
const CoachAthleteLink = require("../models/CoachAthleteLink");
const CoachAccessAuditLog = require("../models/CoachAccessAuditLog");
const { fallbackLinks, fallbackAuditLogs } = require("./coachAccess");

const DEMO_USERS = [
  {
    key: "coach",
    fallbackId: "demo-coach",
    name: "Meera (Demo Coach)",
    email: "demo.coach@athlytic.demo",
    role: "coach",
    profile: {
      sport: "Football performance coaching",
      age: 34,
      weight: 62,
      height: 168,
      sex: "female",
      activityLevel: "high",
      goalType: "maintenance",
      dietaryPreference: "vegetarian",
      goalsSummary: "Demo coach monitoring three sample athletes with different consent scopes.",
      coachFeedback: "Demo workspace: compare readiness, fueling and goal compliance before assigning the next block.",
    },
  },
  {
    key: "athlete",
    fallbackId: "demo-athlete",
    name: "Aarav (Demo Athlete)",
    email: "demo.athlete@athlytic.demo",
    role: "athlete",
    profile: {
      sport: "Football",
      age: 22,
      weight: 70,
      height: 174,
      bodyFatPercent: 12.4,
      sex: "male",
      activityLevel: "high",
      goalType: "muscle_gain",
      dietaryPreference: "vegetarian",
      allergies: [],
      recentIllness: "",
      recentInjuries: "",
      medicalNotes: "Demo medical note: cleared for full training; monitor right ankle after match play.",
      goalsSummary: "Build repeat-sprint capacity, add lean mass and keep sleep above 7.5 hours.",
      coachFeedback: "Strong week. Keep protein distributed across four meals and protect sleep before match day.",
    },
  },
  {
    key: "maya",
    fallbackId: "demo-athlete-maya",
    name: "Maya (Demo Athlete)",
    email: "demo.maya@athlytic.demo",
    role: "athlete",
    profile: {
      sport: "Distance running",
      age: 24,
      weight: 56,
      height: 164,
      bodyFatPercent: 16.1,
      sex: "female",
      activityLevel: "elite",
      goalType: "endurance",
      dietaryPreference: "vegetarian",
      allergies: ["peanuts"],
      recentIllness: "",
      recentInjuries: "",
      medicalNotes: "Demo note not shared with coach in this sample consent setup.",
      goalsSummary: "Prepare for a 10K personal best while keeping weekly load progression controlled.",
      coachFeedback: "Fuel the long run earlier and keep easy days genuinely easy.",
    },
  },
  {
    key: "arjun",
    fallbackId: "demo-athlete-arjun",
    name: "Arjun (Demo Athlete)",
    email: "demo.arjun@athlytic.demo",
    role: "athlete",
    profile: {
      sport: "Basketball",
      age: 21,
      weight: 78,
      height: 186,
      bodyFatPercent: 13.8,
      sex: "male",
      activityLevel: "high",
      goalType: "maintenance",
      dietaryPreference: "default",
      allergies: [],
      recentIllness: "",
      recentInjuries: "Demo sample: mild left-knee soreness after jumping sessions.",
      medicalNotes: "Demo medical note: use low-impact conditioning until soreness settles.",
      goalsSummary: "Maintain strength, improve jump mechanics and return to full court load gradually.",
      coachFeedback: "Swap one court session for bike conditioning this week.",
    },
  },
];

const DEMO_EMAILS = new Set(DEMO_USERS.map((user) => user.email));
// Bump whenever seeded values/formulas change: same-day demo data is
// otherwise treated as fresh and corrected seed values never reach prod.
const DEMO_SEED_VERSION = 2;
let seedQueue = Promise.resolve();

function isDemoEmail(email) {
  return DEMO_EMAILS.has(String(email || "").trim().toLowerCase());
}

// Deterministic ids make concurrent seeds (separate serverless instances
// have separate in-process queues) upsert the same documents instead of
// racing delete+insert into duplicate-key errors on the unique biomarker
// fingerprint / active coach-link indexes.
function deterministicId(seed) {
  return new mongoose.Types.ObjectId(crypto.createHash("sha256").update(seed).digest("hex").slice(0, 24));
}

function withDeterministicIds(records, collection) {
  return records.map((record, index) => ({
    ...record,
    _id: deterministicId(`athlytic-demo:${collection}:${record.athleteId}:${index}`),
  }));
}

async function upsertRecords(Model, records, collection, scopeFilter) {
  const docs = withDeterministicIds(records, collection);
  const keptIds = docs.map((doc) => doc._id);
  if (!docs.length) return keptIds;
  const write = () => Model.bulkWrite(
    docs.map(({ _id, ...fields }) => ({
      updateOne: {
        filter: { _id },
        update: { $set: { ...fields, updatedAt: new Date() }, $setOnInsert: { _id, createdAt: fields.loggedAt || fields.date || new Date() } },
        upsert: true,
      },
    })),
    { ordered: false },
  );
  try {
    await write();
  } catch (error) {
    const duplicate = error?.code === 11000 || error?.writeErrors?.some((entry) => entry.code === 11000);
    if (!duplicate || !scopeFilter) throw error;
    // Legacy random-id demo rows can hold the unique fingerprint / active
    // link slots. Remove only demo-scoped rows outside the deterministic
    // set, then retry the idempotent upsert once.
    await Model.deleteMany({ ...scopeFilter, _id: { $nin: keptIds } });
    await write();
  }
  return keptIds;
}

function startOfIndiaDay(base = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(base);
  const values = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)]));
  return new Date(Date.UTC(values.year, values.month - 1, values.day) - (5 * 60 + 30) * 60 * 1000);
}

function atDayOffset(offset, hour = 12, minute = 0) {
  const date = startOfIndiaDay();
  date.setUTCDate(date.getUTCDate() + offset);
  date.setTime(date.getTime() + (hour * 60 + minute) * 60 * 1000);
  return date;
}

function buildAthleteRecords(athlete, coachId, variant = 0) {
  const athleteId = athlete.id;
  const sleepPattern = variant === 2 ? [6.4, 6.8, 6.2, 7.0, 6.6, 6.9, 6.5] : [7.8, 7.5, 8.1, 7.6, 8.0, 7.9, 8.2, 7.7, 8.0, 7.6, 8.1, 7.8, 8.0, 7.9];
  const sleep = sleepPattern.map((hours, index) => ({
    athleteId,
    hours,
    note: index === sleepPattern.length - 1 ? "Demo sleep log: consistent wind-down, woke refreshed." : "Demo sleep log",
    loggedAt: atDayOffset(index - (sleepPattern.length - 1), 6, 30),
  }));

  const nutrition = [];
  const days = variant === 0 ? 14 : 7;
  for (let offset = -(days - 1); offset <= 0; offset += 1) {
    const wave = ((offset + days) % 4) * 4;
    nutrition.push(
      { athleteId, mealName: "Demo breakfast: oats, yogurt, berries and seeds", protein: 34 + wave, carbs: 82, fats: 18, waterLiters: 0.7, loggedAt: atDayOffset(offset, 8) },
      { athleteId, mealName: "Demo lunch: rice bowl, paneer/tofu, dal and vegetables", protein: 48, carbs: 118 + wave, fats: 24, waterLiters: 0.9, loggedAt: atDayOffset(offset, 13, 15) },
      { athleteId, mealName: "Demo dinner + recovery snack", protein: 52, carbs: 104, fats: 27, waterLiters: 1.1, loggedAt: atDayOffset(offset, 20, 30) },
    );
  }
  nutrition.forEach((meal) => { meal.calories = meal.protein * 4 + meal.carbs * 4 + meal.fats * 9; });

  const workoutTemplates = [
    ["Lower-body strength", "Legs", 68, "high", [["Back squat", "Legs", 4, 6, 82.5], ["Romanian deadlift", "Posterior chain", 3, 8, 90], ["Walking lunge", "Legs", 3, 10, 24]]],
    ["Upper-body power", "Upper body", 58, "moderate", [["Bench press", "Chest", 4, 6, 65], ["Chest-supported row", "Back", 4, 8, 55], ["Half-kneeling press", "Shoulders", 3, 8, 18]]],
    ["Speed + plyometrics", "Athleticism", 46, "high", [["Trap-bar jump", "Power", 4, 4, 60], ["Single-leg hop", "Power", 3, 6, 0], ["Nordic curl progression", "Hamstrings", 3, 5, 0]]],
    ["Full-body strength", "Full body", 64, "moderate", [["Deadlift", "Posterior chain", 4, 5, 120], ["Pull-up", "Back", 4, 7, 10], ["Split squat", "Legs", 3, 8, 28]]],
  ];
  const workoutOffsets = variant === 0 ? [-13, -11, -9, -7, -5, -3, -1, 0] : [-6, -4, -2, 0];
  const workoutRecords = workoutOffsets.map((offset, index) => {
    const [focus, bodyRegion, durationMinutes, intensity, exercises] = workoutTemplates[(index + variant) % workoutTemplates.length];
    const exerciseRecords = exercises.map(([name, region, sets, reps, weightLifted]) => ({
      name,
      bodyRegion: region,
      sets,
      reps,
      weightLifted,
      restSeconds: 90,
      setLogs: Array.from({ length: sets }, () => ({ reps, weightLifted })),
    }));
    const totalLoadKg = exerciseRecords.reduce((sum, exercise) => sum + exercise.sets * exercise.reps * exercise.weightLifted, 0);
    return {
      athleteId,
      focus: `Demo: ${focus}`,
      bodyRegion,
      sets: exerciseRecords.reduce((sum, exercise) => sum + exercise.sets, 0),
      reps: exerciseRecords[0].reps,
      weightLifted: Math.max(...exerciseRecords.map((exercise) => exercise.weightLifted)),
      totalLoadKg,
      averageSetWeightKg: Math.round((exerciseRecords.reduce((sum, exercise) => sum + exercise.sets * exercise.weightLifted, 0) / Math.max(1, exerciseRecords.reduce((sum, exercise) => sum + exercise.sets, 0))) * 100) / 100,
      durationMinutes,
      intensity,
      exercises: exerciseRecords,
      loggedAt: atDayOffset(offset, 17, 30),
    };
  });

  const runOffsets = variant === 0 ? [-12, -10, -8, -6, -4, -2, -1, 0] : [-5, -3, -1, 0];
  const running = runOffsets.map((offset, index) => {
    const distanceKm = [5.2, 6.4, 4.8, 8.1, 5.6, 7.2, 5.0, 6.0][index % 8] + variant * 0.7;
    const paceSeconds = 330 - index * 4 + variant * 12;
    return {
      athleteId,
      distanceKm: Math.round(distanceKm * 10) / 10,
      // Exact to 0.01 min: whole-minute rounding made derived speed
      // contradict the stored pace (5:02/km shown as 12 km/h = 5:00/km).
      durationMinutes: Math.round(distanceKm * paceSeconds / 60 * 100) / 100,
      pace: `${Math.floor(paceSeconds / 60)}:${String(paceSeconds % 60).padStart(2, "0")}`,
      vo2Max: 48.5 + index * 0.2 - variant,
      personalRecord: index === runOffsets.length - 1,
      loggedAt: atDayOffset(offset, 7, 15),
    };
  });

  // Goal progress is computed from the records generated above so the
  // Goals page never contradicts the nutrition/workout/running logs.
  const proteinByDay = new Map();
  nutrition.forEach((meal) => {
    const day = meal.loggedAt.toISOString().slice(0, 10);
    proteinByDay.set(day, (proteinByDay.get(day) || 0) + meal.protein);
  });
  const avgProtein = Math.round(([...proteinByDay.values()].reduce((sum, value) => sum + value, 0) / Math.max(1, proteinByDay.size)) * 10) / 10;
  const rollingStart = atDayOffset(-6, 0);
  const sessionsLast7Days = workoutRecords.filter((workout) => workout.loggedAt >= rollingStart).length;
  const runningKmLast7Days = Math.round(running.filter((run) => run.loggedAt >= rollingStart).reduce((sum, run) => sum + run.distanceKm, 0) * 10) / 10;
  const bestDeadliftKg = Math.max(0, ...workoutRecords.flatMap((workout) => workout.exercises.filter((exercise) => exercise.name === "Deadlift").map((exercise) => exercise.weightLifted)));
  const goalRecords = [
    { athleteId, title: "Demo: 150g protein daily average", category: "protein", targetValue: 150, currentValue: avgProtein, unit: "g/day", deadline: atDayOffset(14, 23), source: "coach", assignedByCoachId: coachId },
    { athleteId, title: "Demo: five strength sessions in 7 days", category: "gym", targetValue: 5, currentValue: sessionsLast7Days, unit: "sessions", deadline: atDayOffset(4, 23), source: "coach", assignedByCoachId: coachId },
    { athleteId, title: "Demo: 35 km running in 7 days", category: "running", targetValue: 35, currentValue: runningKmLast7Days, unit: "km", deadline: atDayOffset(5, 23), source: "athlete" },
    { athleteId, title: "Demo: deadlift progression", category: "strength", targetValue: 140, currentValue: bestDeadliftKg, unit: "kg", deadline: atDayOffset(28, 23), source: "athlete" },
  ];

  const biomarkerRecords = [
    {
      athleteId,
      date: atDayOffset(-42, 9),
      hemoglobin: 14.1, hematocrit: 42.8, rbc: 4.9, wbc: 6.4, platelets: 248,
      ferritin: 58, vitaminD: 29, vitaminB12: 412, tsh: 2.1, glucose: 88, hba1c: 5.2, creatinine: 0.92,
      labName: "Athlytic Demo Lab", patientName: athlete.name, source: "Demo sample panel", importSource: "Demo sample data",
      fingerprint: `demo-${athlete.key}-panel-1`, fasting: true,
      notes: "Sample values for product demonstration only; not a real lab report.",
      units: { hemoglobin: "g/dL", ferritin: "ng/mL", vitaminD: "ng/mL", vitaminB12: "pg/mL" },
    },
    {
      athleteId,
      date: atDayOffset(-7, 9),
      hemoglobin: 14.5, hematocrit: 43.6, rbc: 5.0, wbc: 6.1, platelets: 261,
      ferritin: 72, vitaminD: 36, vitaminB12: 468, tsh: 1.9, glucose: 86, hba1c: 5.1, creatinine: 0.9,
      labName: "Athlytic Demo Lab", patientName: athlete.name, source: "Demo sample panel", importSource: "Demo sample data",
      fingerprint: `demo-${athlete.key}-panel-2`, fasting: true,
      notes: "Sample values for product demonstration only; not a real lab report.",
      units: { hemoglobin: "g/dL", ferritin: "ng/mL", vitaminD: "ng/mL", vitaminB12: "pg/mL" },
    },
  ];

  return { sleep, nutrition, workouts: workoutRecords, running, goals: goalRecords, biomarkers: biomarkerRecords };
}

function removeFallbackByAthlete(array, athleteIds) {
  for (let index = array.length - 1; index >= 0; index -= 1) {
    if (athleteIds.has(String(array[index].athleteId))) array.splice(index, 1);
  }
}

async function upsertDemoUsers(passwordHash) {
  const users = {};
  if (isDatabaseConnected()) {
    for (const definition of DEMO_USERS) {
      const existing = await User.findOne({ email: definition.email });
      if (existing && !existing.isDemo) {
        const error = new Error("Demo workspace is unavailable because a reserved demo email is already registered.");
        error.statusCode = 409;
        throw error;
      }
      let user;
      try {
        user = await User.findOneAndUpdate(
        { email: definition.email },
        {
          $set: {
            name: definition.name,
            passwordHash,
            role: definition.role,
            roles: [definition.role],
            profile: definition.profile,
            isDemo: true,
            demoSeedVersion: DEMO_SEED_VERSION,
            lastLoginAt: new Date(),
          },
          $inc: { loginCount: 1 },
          $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 },
        },
        { upsert: true, returnDocument: "after", runValidators: true },
        ).lean();
      } catch (error) {
        // Concurrent first-time demo entry on another instance won the
        // unique-email insert race; re-read/update the row it created.
        if (error?.code !== 11000) throw error;
        user = await User.findOneAndUpdate(
          { email: definition.email },
          { $set: { name: definition.name, role: definition.role, roles: [definition.role], profile: definition.profile, isDemo: true, demoSeedVersion: DEMO_SEED_VERSION, lastLoginAt: new Date() } },
          { returnDocument: "after", runValidators: true },
        ).lean();
      }
      users[definition.key] = { ...definition, ...user, id: String(user._id) };
    }
    return users;
  }

  for (const definition of DEMO_USERS) {
    let user = sampleUsers.find((entry) => entry.email === definition.email);
    if (user && !user.isDemo) {
      const error = new Error("Demo workspace is unavailable because a reserved demo email is already registered.");
      error.statusCode = 409;
      throw error;
    }
    if (!user) {
      user = { id: definition.fallbackId, email: definition.email, loginCount: 0, createdAt: new Date().toISOString() };
      sampleUsers.push(user);
    }
    Object.assign(user, {
      name: definition.name,
      passwordHash,
      role: definition.role,
      roles: [definition.role],
      profile: definition.profile,
      isDemo: true,
      demoSeedVersion: DEMO_SEED_VERSION,
      lastLoginAt: new Date().toISOString(),
      loginCount: (user.loginCount || 0) + 1,
    });
    delete user.passwordResetTokenHash;
    delete user.passwordResetExpiresAt;
    users[definition.key] = { ...definition, ...user, id: String(user.id) };
  }
  return users;
}

async function loadFreshDemoUsers() {
  if (!isDatabaseConnected()) return null;
  const found = await User.find({ email: { $in: [...DEMO_EMAILS] }, isDemo: true }).lean();
  if (found.length !== DEMO_USERS.length) return null;
  const users = {};
  for (const definition of DEMO_USERS) {
    const user = found.find((entry) => entry.email === definition.email);
    if (!user) return null;
    users[definition.key] = { ...definition, ...user, id: String(user._id) };
  }
  // Demo data is read-only, so a same-day dataset needs no reset. Skipping
  // the delete+reinsert on every entry/switch removes the cross-instance
  // race and the cold-start timeout that intermittently broke switching.
  const [nutritionToday, workouts, biomarkers, activeLinks] = await Promise.all([
    NutritionLog.countDocuments({ athleteId: users.athlete.id, loggedAt: { $gte: startOfIndiaDay() } }),
    Workout.countDocuments({ athleteId: users.athlete.id }),
    BiomarkerLog.countDocuments({ athleteId: users.athlete.id }),
    CoachAthleteLink.countDocuments({ coachId: users.coach.id, status: "active" }),
  ]);
  const fresh = found.every((user) => user.demoSeedVersion === DEMO_SEED_VERSION)
    && nutritionToday >= 3 && workouts >= 8 && biomarkers >= 2 && activeLinks >= 3;
  return fresh ? users : null;
}

async function seedDemoDataUnlocked() {
  const freshUsers = await loadFreshDemoUsers().catch(() => null);
  if (freshUsers) return freshUsers;
  const passwordHash = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10);
  const users = await upsertDemoUsers(passwordHash);
  const athletes = [users.athlete, users.maya, users.arjun];
  const athleteIds = athletes.map((athlete) => athlete.id);
  const athleteIdSet = new Set(athleteIds);
  const recordsByAthlete = athletes.map((athlete, index) => buildAthleteRecords(athlete, users.coach.id, index));
  const all = (key) => recordsByAthlete.flatMap((records) => records[key]);
  const achievementRecords = [
    { athleteId: users.athlete.id, label: "Demo: 14-day fueling streak", description: "Sample achievement unlocked by consistent protein logging.", icon: "fuel" },
    { athleteId: users.athlete.id, label: "Demo: 6 km personal best", description: "Sample running milestone from the seeded training block.", icon: "run" },
    { athleteId: users.maya.id, label: "Demo: long-run builder", description: "Sample endurance milestone.", icon: "run" },
    { athleteId: users.arjun.id, label: "Demo: strength maintained", description: "Sample return-to-play milestone.", icon: "strength" },
  ];
  const communityRecords = [
    { athleteId: users.athlete.id, athlete: users.athlete.name, content: "Demo post: sleep and protein stayed consistent through a heavy training week.", likes: 18 },
    { athleteId: users.maya.id, athlete: users.maya.name, content: "Demo post: easy miles done, saving the hard effort for the weekend long run.", likes: 11 },
  ];
  const linkDefinitions = [
    { athlete: users.athlete, permissions: { performance: true, nutrition: true, biomarkers: true, medicalNotes: true } },
    { athlete: users.maya, permissions: { performance: true, nutrition: true, biomarkers: false, medicalNotes: false } },
    { athlete: users.arjun, permissions: { performance: true, nutrition: false, biomarkers: false, medicalNotes: true } },
  ];

  if (isDatabaseConnected()) {
    const linkRecords = linkDefinitions.map(({ athlete, permissions }) => ({
      coachId: users.coach.id,
      athleteId: athlete.id,
      invitedEmail: athlete.email,
      status: "active",
      permissions,
      requestedPermissions: permissions,
    }));
    const collections = [
      [Workout, all("workouts"), "workouts"],
      [NutritionLog, all("nutrition"), "nutrition"],
      [RunningData, all("running"), "running"],
      [SleepLog, all("sleep"), "sleep"],
      [Goal, all("goals"), "goals"],
      [BiomarkerLog, all("biomarkers"), "biomarkers"],
      [Achievement, achievementRecords, "achievements"],
      [CommunityPost, communityRecords, "community"],
      [CoachAthleteLink, linkRecords, "coach-links"],
    ];
    const keptIds = await Promise.all(collections.map(([Model, records, name], index) =>
      upsertRecords(Model, records, name, index === 8 ? { coachId: users.coach.id } : { athleteId: { $in: athleteIds } })));
    // Prune only stale demo rows (e.g. legacy random-id seeds); concurrent
    // seeds keep the same deterministic ids, so this cannot delete theirs.
    await Promise.all([
      ...collections.slice(0, 8).map(([Model], index) =>
        Model.deleteMany({ athleteId: { $in: athleteIds }, _id: { $nin: keptIds[index] } })),
      CoachAthleteLink.deleteMany({ coachId: users.coach.id, _id: { $nin: keptIds[8] } }),
      CoachAccessAuditLog.deleteMany({ coachId: users.coach.id }),
    ]);
  } else {
    [workouts, nutritionLogs, runningSessions, sleepLogs, goals, achievements, communityPosts, fallbackBiomarkers]
      .forEach((array) => removeFallbackByAthlete(array, athleteIdSet));
    for (let index = fallbackLinks.length - 1; index >= 0; index -= 1) {
      if (String(fallbackLinks[index].coachId) === users.coach.id) fallbackLinks.splice(index, 1);
    }
    for (let index = fallbackAuditLogs.length - 1; index >= 0; index -= 1) {
      if (String(fallbackAuditLogs[index].coachId) === users.coach.id) fallbackAuditLogs.splice(index, 1);
    }
    const withIds = (records, prefix) => records.map((record, index) => ({ id: `${prefix}-${index + 1}`, ...record, createdAt: record.loggedAt || record.date || new Date().toISOString(), updatedAt: new Date().toISOString() }));
    workouts.push(...withIds(all("workouts"), "demo-workout"));
    nutritionLogs.push(...withIds(all("nutrition"), "demo-nutrition"));
    runningSessions.push(...withIds(all("running"), "demo-running"));
    sleepLogs.push(...withIds(all("sleep"), "demo-sleep"));
    goals.push(...withIds(all("goals"), "demo-goal"));
    fallbackBiomarkers.push(...withIds(all("biomarkers"), "demo-biomarker"));
    achievements.push(...withIds(achievementRecords, "demo-achievement"));
    communityPosts.push(...withIds(communityRecords, "demo-community"));
    fallbackLinks.push(...linkDefinitions.map(({ athlete, permissions }, index) => ({
      id: `demo-link-${index + 1}`,
      coachId: users.coach.id,
      athleteId: athlete.id,
      invitedEmail: athlete.email,
      status: "active",
      permissions,
      requestedPermissions: permissions,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })));
  }

  return users;
}

function ensureDemoData() {
  // Serialize resets so simultaneous demo entries cannot duplicate or
  // partially delete the shared sample dataset.
  const current = seedQueue.then(seedDemoDataUnlocked, seedDemoDataUnlocked);
  seedQueue = current.catch(() => undefined);
  return current;
}

module.exports = { DEMO_USERS, DEMO_EMAILS, DEMO_SEED_VERSION, isDemoEmail, ensureDemoData, deterministicId, withDeterministicIds };
