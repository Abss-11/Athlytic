const express = require("express");
const { protect } = require("../middleware/auth");
const { getCurrentUser, saveCurrentUser } = require("../utils/currentUser");
const { buildMacroPlan, normalizeList } = require("../utils/macroPlanner");
const { listRecords } = require("../utils/persistence");
const { removeCoachAccessDataForUser, listCoachAccessAuditLogs } = require("../utils/coachAccess");
const { isDatabaseConnected } = require("../config/db");
const User = require("../models/User");
const Workout = require("../models/Workout");
const NutritionLog = require("../models/NutritionLog");
const RunningData = require("../models/RunningData");
const SleepLog = require("../models/SleepLog");
const Goal = require("../models/Goal");
const BiomarkerLog = require("../models/BiomarkerLog");
const Achievement = require("../models/Achievement");
const CommunityPost = require("../models/CommunityPost");
const { sampleUsers, workouts, nutritionLogs, runningSessions, sleepLogs, goals, achievements, communityPosts } = require("../data/sampleData");
const { fallbackBiomarkers } = require("../data/fallbackData");
const { dedupeBiomarkerRecords } = require("../utils/biomarkerDedupe");

const router = express.Router();

function sanitizeNumber(value, { min, max } = {}) {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return undefined;
  }

  if (min !== undefined && parsed < min) {
    return min;
  }

  if (max !== undefined && parsed > max) {
    return max;
  }

  return parsed;
}

function sanitizeText(value) {
  if (typeof value !== "string") {
    return undefined;
  }

  const text = value.trim();
  return text.length > 0 ? text : "";
}

function buildProfileUpdates(rawProfile = {}) {
  const updates = {};
  const sport = sanitizeText(rawProfile.sport);
  const goalsSummary = sanitizeText(rawProfile.goalsSummary);
  const recentIllness = sanitizeText(rawProfile.recentIllness);
  const recentInjuries = sanitizeText(rawProfile.recentInjuries);
  const dietaryPreference = sanitizeText(rawProfile.dietaryPreference);
  const medicalNotes = sanitizeText(rawProfile.medicalNotes);
  const sex = sanitizeText(rawProfile.sex);
  const activityLevel = sanitizeText(rawProfile.activityLevel);
  const goalType = sanitizeText(rawProfile.goalType);
  const age = sanitizeNumber(rawProfile.age, { min: 12, max: 90 });
  const weight = sanitizeNumber(rawProfile.weight, { min: 25, max: 250 });
  const height = sanitizeNumber(rawProfile.height, { min: 120, max: 230 });
  const bodyFatPercent = sanitizeNumber(rawProfile.bodyFatPercent, { min: 2, max: 70 });

  if (sport !== undefined) updates.sport = sport;
  if (goalsSummary !== undefined) updates.goalsSummary = goalsSummary;
  if (recentIllness !== undefined) updates.recentIllness = recentIllness;
  if (recentInjuries !== undefined) updates.recentInjuries = recentInjuries;
  if (dietaryPreference !== undefined) updates.dietaryPreference = dietaryPreference;
  if (medicalNotes !== undefined) updates.medicalNotes = medicalNotes;
  if (sex !== undefined) updates.sex = sex;
  if (activityLevel !== undefined) updates.activityLevel = activityLevel;
  if (goalType !== undefined) updates.goalType = goalType;
  if (age !== undefined) updates.age = age;
  if (weight !== undefined) updates.weight = weight;
  if (height !== undefined) updates.height = height;
  if (bodyFatPercent !== undefined) updates.bodyFatPercent = bodyFatPercent;

  if (rawProfile.allergies !== undefined) {
    updates.allergies = normalizeList(rawProfile.allergies);
  }

  return updates;
}

function toPublicUser(user, activeRole = user.role) {
  return {
    id: user._id ? String(user._id) : user.id,
    name: user.name,
    email: user.email,
    role: activeRole,
    roles: Array.isArray(user.roles) && user.roles.length > 0 ? user.roles : [user.role],
    isDemo: Boolean(user.isDemo),
    profile: user.profile || {},
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

router.use(protect);

router.get("/me", async (req, res) => {
  const currentUser = await getCurrentUser(req);
  if (!currentUser) {
    return res.status(404).json({ message: "User account not found." });
  }

  return res.json({
    user: toPublicUser(currentUser, req.user.role),
    macroPlan: buildMacroPlan(currentUser.profile || {}),
  });
});

router.put("/me", async (req, res) => {
  const payload = req.body || {};
  const requestedName = sanitizeText(payload.name);
  const profileUpdates = buildProfileUpdates(payload.profile || payload);
  const updates = {};

  if (requestedName !== undefined) {
    updates.name = requestedName;
  }

  if (Object.keys(profileUpdates).length > 0) {
    updates.profile = profileUpdates;
  }

  if (Object.keys(updates).length === 0) {
    const currentUser = await getCurrentUser(req);
    if (!currentUser) {
      return res.status(404).json({ message: "User account not found." });
    }

    return res.json({
      user: toPublicUser(currentUser, req.user.role),
      macroPlan: buildMacroPlan(currentUser.profile || {}),
    });
  }

  const updatedUser = await saveCurrentUser(req, updates);
  if (!updatedUser) {
    return res.status(404).json({ message: "User account not found." });
  }

  return res.json({
    user: toPublicUser(updatedUser, req.user.role),
    macroPlan: buildMacroPlan(updatedUser.profile || {}),
  });
});

router.get("/me/export", async (req, res) => {
  const currentUser = await getCurrentUser(req);
  if (!currentUser) return res.status(404).json({ message: "User account not found." });
  const athleteId = req.user.sub;
  const [workoutRecords, nutritionRecords, runningRecords, sleepRecords, goalRecords, biomarkerRecords, achievementRecords, communityRecords] = await Promise.all([
    listRecords({ model: Workout, fallback: workouts, filter: { athleteId } }),
    listRecords({ model: NutritionLog, fallback: nutritionLogs, filter: { athleteId } }),
    listRecords({ model: RunningData, fallback: runningSessions, filter: { athleteId } }),
    listRecords({ model: SleepLog, fallback: sleepLogs, filter: { athleteId } }),
    listRecords({ model: Goal, fallback: goals, filter: { athleteId } }),
    listRecords({ model: BiomarkerLog, fallback: fallbackBiomarkers, filter: { athleteId } }).then(dedupeBiomarkerRecords),
    listRecords({ model: Achievement, fallback: achievements, filter: { athleteId } }),
    listRecords({ model: CommunityPost, fallback: communityPosts, filter: { athleteId } }),
  ]);

  return res.json({
    exportedAt: new Date().toISOString(),
    account: toPublicUser(currentUser, req.user.role),
    profile: currentUser.profile || {},
    records: {
      workouts: workoutRecords,
      nutrition: nutritionRecords,
      running: runningRecords,
      sleep: sleepRecords,
      goals: goalRecords,
      biomarkers: biomarkerRecords,
      achievements: achievementRecords,
      community: communityRecords,
    },
    coachConsentHistory: await listCoachAccessAuditLogs(athleteId),
  });
});

router.delete("/me", async (req, res) => {
  if (req.body?.confirmation !== "DELETE") {
    return res.status(400).json({ message: 'Type "DELETE" to confirm account deletion.' });
  }

  const currentUser = await getCurrentUser(req);
  if (!currentUser) return res.status(404).json({ message: "User account not found." });
  const athleteId = req.user.sub;

  if (isDatabaseConnected()) {
    await Promise.all([
      Workout.deleteMany({ athleteId }),
      NutritionLog.deleteMany({ athleteId }),
      RunningData.deleteMany({ athleteId }),
      SleepLog.deleteMany({ athleteId }),
      Goal.deleteMany({ athleteId }),
      BiomarkerLog.deleteMany({ athleteId }),
      Achievement.deleteMany({ athleteId }),
      CommunityPost.deleteMany({ athleteId }),
      User.deleteOne({ _id: currentUser.id || req.user.sub }),
    ]);
  } else {
    const ownedArrays = [workouts, nutritionLogs, runningSessions, sleepLogs, goals, fallbackBiomarkers, achievements, communityPosts];
    ownedArrays.forEach((records) => {
      for (let index = records.length - 1; index >= 0; index -= 1) {
        if (String(records[index].athleteId) === String(athleteId)) records.splice(index, 1);
      }
    });
    const userIndex = sampleUsers.findIndex((entry) => String(entry.id) === String(athleteId));
    if (userIndex >= 0) sampleUsers.splice(userIndex, 1);
  }
  await removeCoachAccessDataForUser(athleteId);
  return res.status(204).send();
});

module.exports = router;
