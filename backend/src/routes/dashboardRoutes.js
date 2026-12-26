const express = require("express");
const { goals, nutritionLogs, runningSessions, sleepLogs, workouts } = require("../data/sampleData");
const { protect, requireRole } = require("../middleware/auth");
const Goal = require("../models/Goal");
const NutritionLog = require("../models/NutritionLog");
const RunningData = require("../models/RunningData");
const SleepLog = require("../models/SleepLog");
const Workout = require("../models/Workout");
const BiomarkerLog = require("../models/BiomarkerLog");
const { listRecords } = require("../utils/persistence");
const { getCurrentUser } = require("../utils/currentUser");
const { buildMacroPlan } = require("../utils/macroPlanner");
const { listLinks, findUserById, normalizePermissions } = require("../utils/coachAccess");
const { hasUserRole } = require("../utils/userRoles");
const { dedupeBiomarkerRecords } = require("../utils/biomarkerDedupe");
const { isActiveGoal } = require("../utils/goals");
const {
  filterRecordsForDay,
  sumNutrition,
  nutritionCalories,
  sumRunningDistance,
  sumSleepHours,
  sumWorkoutDuration,
  sumWeightLifted,
  calculateReadinessScore,
  buildUnifiedState,
  buildLastNDaySeries,
  buildYesterdayDeltaText,
  round,
} = require("../utils/dailyMetrics");

const router = express.Router();

function filterByAthlete(records, athleteId) {
  if (!athleteId) {
    return records;
  }

  return records.filter((record) => record.athleteId === athleteId);
}

router.get("/athlete", protect, async (req, res) => {
  const athleteId = req.user?.sub;
  const recordFilter = { athleteId };
  // One parallel batch instead of seven sequential round-trips: on a cold
  // serverless start each awaited query added a full DB latency hop.
  const [currentUser, scopedGoals, scopedNutritionLogs, scopedRunningSessions, scopedSleepLogs, scopedWorkouts, biomarkerRecords] =
    await Promise.all([
      getCurrentUser(req),
      listRecords({ model: Goal, fallback: goals, filter: recordFilter }),
      listRecords({ model: NutritionLog, fallback: nutritionLogs, filter: recordFilter }),
      listRecords({ model: RunningData, fallback: runningSessions, filter: recordFilter }),
      listRecords({ model: SleepLog, fallback: sleepLogs, filter: recordFilter }),
      listRecords({ model: Workout, fallback: workouts, filter: recordFilter }),
      listRecords({ model: BiomarkerLog, fallback: [], filter: recordFilter }),
    ]);
  const macroPlan = buildMacroPlan(currentUser?.profile || {});
  const targets = macroPlan.dailyTargets;
  const scopedBiomarkers = dedupeBiomarkerRecords(biomarkerRecords).sort(
    (a, b) => new Date(b.date) - new Date(a.date)
  );
  const todayNutritionLogs = filterRecordsForDay(scopedNutritionLogs, 0);
  const yesterdayNutritionLogs = filterRecordsForDay(scopedNutritionLogs, -1);
  const todayWorkouts = filterRecordsForDay(scopedWorkouts, 0);
  const yesterdayWorkouts = filterRecordsForDay(scopedWorkouts, -1);
  const todayRunningSessions = filterRecordsForDay(scopedRunningSessions, 0);
  const yesterdayRunningSessions = filterRecordsForDay(scopedRunningSessions, -1);
  const todaySleepLogs = filterRecordsForDay(scopedSleepLogs, 0);
  const yesterdaySleepLogs = filterRecordsForDay(scopedSleepLogs, -1);
  const todayNutrition = sumNutrition(todayNutritionLogs);
  const yesterdayNutrition = sumNutrition(yesterdayNutritionLogs);
  const todayDistanceKm = round(sumRunningDistance(todayRunningSessions));
  const yesterdayDistanceKm = round(sumRunningDistance(yesterdayRunningSessions));
  const todaySleepHours = round(sumSleepHours(todaySleepLogs));
  const yesterdaySleepHours = round(sumSleepHours(yesterdaySleepLogs));
  const recentWorkouts = [];
  const recentSleepLogs = [];
  for (let offset = -2; offset <= 0; offset++) {
    recentWorkouts.push(...filterRecordsForDay(scopedWorkouts, offset));
    recentSleepLogs.push(...filterRecordsForDay(scopedSleepLogs, offset));
  }

  const unifiedState = buildUnifiedState({
    todayNutrition: todayNutritionLogs,
    todayWorkouts,
    todayRunningSessions: todayRunningSessions,
    todaySleepLogs,
    recentWorkouts,
    recentSleepLogs,
    goals: scopedGoals,
    targets,
  });
  const yesterdayState = buildUnifiedState({
    todayNutrition: yesterdayNutritionLogs,
    todayWorkouts: yesterdayWorkouts,
    todayRunningSessions: yesterdayRunningSessions,
    todaySleepLogs: yesterdaySleepLogs,
    recentWorkouts: yesterdayWorkouts,
    recentSleepLogs: yesterdaySleepLogs,
    goals: scopedGoals,
    targets,
  });
  const todayScore = unifiedState.performanceScore;
  const yesterdayScore = yesterdayState.performanceScore;
  const todayTrainingLoad = unifiedState.trainingLoad;
  const yesterdayTrainingLoad = yesterdayState.trainingLoad;
  const workoutSeries = buildLastNDaySeries(scopedWorkouts, 7, sumWorkoutDuration);
  const proteinSeries = buildLastNDaySeries(scopedNutritionLogs, 7, (records) => sumNutrition(records).protein);
  const carbsSeries = buildLastNDaySeries(scopedNutritionLogs, 7, (records) => sumNutrition(records).carbs);
  const runningSeries = buildLastNDaySeries(scopedRunningSessions, 7, sumRunningDistance);
  const strengthSeries = buildLastNDaySeries(scopedWorkouts, 7, sumWeightLifted);

  const aiInsights = [];
  const aiContext = {
    workouts: scopedWorkouts.length,
    meals: scopedNutritionLogs.length,
    sleep: scopedSleepLogs.length,
    goals: scopedGoals.length,
    biomarkerPanels: scopedBiomarkers.length,
  };
  if (scopedBiomarkers.length > 0) {
    aiInsights.push(`${scopedBiomarkers.length} biomarker panel${scopedBiomarkers.length === 1 ? " is" : "s are"} saved as context. Review the lab reference ranges with a qualified clinician; Athlytic does not diagnose conditions.`);
  }
  const hasAnyActivity = scopedWorkouts.length + scopedNutritionLogs.length + scopedRunningSessions.length
    + scopedSleepLogs.length + scopedGoals.length + scopedBiomarkers.length > 0;
  if (!hasAnyActivity) {
    aiInsights.push(unifiedState.message);
  } else {
    if (!unifiedState.coverage.hasAny) {
      aiInsights.push("Nothing logged today yet, but your earlier activity this week is on record — recommendations below use that logged data, not a blank slate.");
    }
    if (currentUser?.profile?.coachFeedback) {
      aiInsights.push(`💬 Coach Note: "${currentUser.profile.coachFeedback}"`);
    }
    if (todayNutrition.calories === 0 && todayWorkouts.length === 0 && todayDistanceKm === 0) {
      aiInsights.push("No activity logged for today yet. Start with one meal, workout, or run to begin tracking.");
    }
    if (todayNutritionLogs.length > 0 && todayNutrition.protein < targets.protein) {
      aiInsights.push(
        `Protein is ${Math.max(0, round(targets.protein - todayNutrition.protein))}g below today's target.`
      );
    }
    if (todayRunningSessions.length > 0 && yesterdayRunningSessions.length > 0 && todayDistanceKm > yesterdayDistanceKm) {
      aiInsights.push(`Running distance was ${round(todayDistanceKm - yesterdayDistanceKm)} km higher than yesterday (single-day comparison, not a trend).`);
    }
    if (todayWorkouts.length > 0 && yesterdayWorkouts.length > 0 && todayWorkouts.length > yesterdayWorkouts.length) {
      aiInsights.push("More workouts were logged today than yesterday (single-day comparison, not a consistency trend).");
    }
    if (todaySleepLogs.length > 0 && todaySleepHours < 7) {
      aiInsights.push("Sleep is below 7 hours today. Recovery may be impacted.");
    }
    if (unifiedState.coverage.hasMinimum && todayNutritionLogs.length > 0) {
      for (const recommendation of macroPlan.aiAdvice.slice(0, 2)) {
        aiInsights.push(recommendation);
      }
    }
    if (unifiedState.readinessScore !== null && unifiedState.readinessScore < 70) {
      aiInsights.push(`Readiness is low (${unifiedState.readinessScore}/100) from logged sleep and training load. Review recovery before your next hard session.`);
    }
  }

  res.json({
    readinessScore: unifiedState.readinessScore,
    performanceScore: todayScore,
    performanceDelta: todayScore === null || yesterdayScore === null ? null : todayScore - yesterdayScore,
    metrics: { ...unifiedState, hasAnyActivity },
    aiDisclaimer: "Athlytic provides performance context, not medical diagnosis. Review biomarkers and health concerns with a qualified clinician.",
    sleepHours: todaySleepHours,
    dailyStats: {
      protein: {
        today: round(todayNutrition.protein),
        yesterday: round(yesterdayNutrition.protein),
        target: targets.protein,
      },
      carbs: {
        today: round(todayNutrition.carbs),
        yesterday: round(yesterdayNutrition.carbs),
        target: targets.carbs,
      },
      fats: {
        today: round(todayNutrition.fats),
        yesterday: round(yesterdayNutrition.fats),
        target: targets.fats,
      },
      water: {
        today: round(todayNutrition.waterLiters),
        yesterday: round(yesterdayNutrition.waterLiters),
        target: targets.waterLiters,
      },
      calories: {
        today: round(todayNutrition.calories),
        yesterday: round(yesterdayNutrition.calories),
        target: targets.calories,
      },
      sleep: {
        today: todaySleepHours,
        yesterday: yesterdaySleepHours,
        target: targets.sleepHours,
      },
      workouts: {
        today: todayWorkouts.length,
        yesterday: yesterdayWorkouts.length,
        target: 1,
      },
      runningDistance: {
        today: todayDistanceKm,
        yesterday: yesterdayDistanceKm,
        target: targets.runningDistanceKm,
      },
      trainingLoad: {
        today: todayTrainingLoad,
        yesterday: yesterdayTrainingLoad,
        target: 60,
      },
    },
    aiInsights,
    aiContext,
    macroPlan,
    deltas: {
      protein: buildYesterdayDeltaText(todayNutrition.protein, yesterdayNutrition.protein, "g"),
      calories: buildYesterdayDeltaText(todayNutrition.calories, yesterdayNutrition.calories, " kcal"),
      sleep: buildYesterdayDeltaText(todaySleepHours, yesterdaySleepHours, "h"),
      performanceScore: todayScore === null ? "Not enough data" : buildYesterdayDeltaText(todayScore, yesterdayScore || 0),
    },
    charts: {
      weeklyWorkoutProgress: {
        labels: workoutSeries.labels,
        datasets: [
          {
            label: "Duration (min)",
            data: workoutSeries.values,
            borderColor: "#4c80ff",
            backgroundColor: "rgba(76, 128, 255, 0.18)",
            tension: 0.35,
            fill: true,
          },
        ],
      },
      nutritionTrend: {
        labels: proteinSeries.labels,
        datasets: [
          {
            label: "Protein",
            data: proteinSeries.values,
            backgroundColor: "#7dff52",
            borderRadius: 12,
          },
          {
            label: "Carbs",
            data: carbsSeries.values,
            backgroundColor: "#4c80ff",
            borderRadius: 12,
          },
        ],
      },
      runningPerformance: {
        labels: runningSeries.labels,
        datasets: [
          {
            label: "Distance (km)",
            data: runningSeries.values,
            borderColor: "#7dff52",
            backgroundColor: "rgba(125, 255, 82, 0.16)",
            tension: 0.35,
            fill: true,
          },
        ],
      },
      strengthImprovement: {
        labels: strengthSeries.labels,
        datasets: [
          {
            label: "Weight lifted",
            data: strengthSeries.values,
            backgroundColor: "#4c80ff",
            borderRadius: 10,
          },
        ],
      },
    },
    goals: scopedGoals.map((goal) => ({ ...goal, isActive: isActiveGoal(goal) })),
    workouts: todayWorkouts,
    nutritionLogs: todayNutritionLogs.map((r) => ({ ...r, calories: round(nutritionCalories(r)) })),
    runningSessions: todayRunningSessions,
    sleepLogs: todaySleepLogs,
  });
});

router.get("/notifications", protect, async (req, res) => {
  const athleteId = req.user?.sub;
  const recordFilter = { athleteId };
  // Scope in the query (was: load every user's records, filter in memory)
  // and run the batch in parallel.
  const [currentUser, scopedSleepLogs, scopedWorkouts, scopedRunningSessions, scopedNutritionLogs, scopedGoals] =
    await Promise.all([
      getCurrentUser(req),
      listRecords({ model: SleepLog, fallback: sleepLogs, filter: recordFilter }),
      listRecords({ model: Workout, fallback: workouts, filter: recordFilter }),
      listRecords({ model: RunningData, fallback: runningSessions, filter: recordFilter }),
      listRecords({ model: NutritionLog, fallback: nutritionLogs, filter: recordFilter }),
      listRecords({ model: Goal, fallback: goals, filter: recordFilter }),
    ]);
  const targets = buildMacroPlan(currentUser?.profile || {}).dailyTargets;
  
  const todaySleepLogs = filterRecordsForDay(scopedSleepLogs, 0);
  const yesterdaySleepLogs = filterRecordsForDay(scopedSleepLogs, -1);
  const todayWorkouts = filterRecordsForDay(scopedWorkouts, 0);
  const yesterdayWorkouts = filterRecordsForDay(scopedWorkouts, -1);
  const todayRunningSessions = filterRecordsForDay(scopedRunningSessions, 0);
  const yesterdayRunningSessions = filterRecordsForDay(scopedRunningSessions, -1);
  const todayNutritionLogs = filterRecordsForDay(scopedNutritionLogs, 0);
  const recentWorkouts = [];
  const recentSleepLogs = [];
  for (let offset = -2; offset <= 0; offset += 1) {
    recentWorkouts.push(...filterRecordsForDay(scopedWorkouts, offset));
    recentSleepLogs.push(...filterRecordsForDay(scopedSleepLogs, offset));
  }
  
  const todaySleepHours = round(sumSleepHours(todaySleepLogs));
  const yesterdaySleepHours = round(sumSleepHours(yesterdaySleepLogs));
  const todayDistanceKm = round(sumRunningDistance(todayRunningSessions));
  const yesterdayDistanceKm = round(sumRunningDistance(yesterdayRunningSessions));
  const notificationState = buildUnifiedState({
    todayNutrition: todayNutritionLogs,
    todayWorkouts,
    todayRunningSessions,
    todaySleepLogs,
    recentWorkouts,
    recentSleepLogs,
    goals: scopedGoals,
    targets,
  });

  const notifications = [];

  if (!notificationState.coverage.hasAny) {
    return res.json([
      {
        id: "not_enough_data",
        title: "Not enough data",
        message: notificationState.message,
        type: "info",
      },
    ]);
  }

  if (todaySleepLogs.length > 0 && yesterdaySleepLogs.length > 0 && todaySleepHours < yesterdaySleepHours) {
    notifications.push({
      id: "sleep_drop",
      title: "Sleep Alert",
      message: `You slept ${round(yesterdaySleepHours - todaySleepHours)} hours less than yesterday. Recovery may be impacted.`,
      type: "warning"
    });
  }

  if (todayWorkouts.length > 0 && yesterdayWorkouts.length > 0 && todayWorkouts.length < yesterdayWorkouts.length) {
    notifications.push({
      id: "workout_drop",
      title: "Workout Consistency",
      message: "You logged fewer workouts today compared to yesterday.",
      type: "info"
    });
  }

  if (yesterdayDistanceKm > 0 && todayDistanceKm < yesterdayDistanceKm) {
    notifications.push({
      id: "running_drop",
      title: "Running Volume Down",
      message: `Running distance dropped by ${round(yesterdayDistanceKm - todayDistanceKm)} km vs yesterday.`,
      type: "warning"
    });
  }

  if (notifications.length === 0 && notificationState.readinessScore !== null && notificationState.readinessScore < 70) {
    notifications.push({
      id: "recovery_priority",
      title: "Prioritize recovery",
      message: `Readiness is ${notificationState.readinessScore}/100 from your logged sleep and training load.`,
      type: "warning",
    });
  }

  if (notifications.length === 0 && notificationState.readinessScore === null) {
    return res.json([
      {
        id: "not_enough_data",
        title: "Not enough data",
        message: "Log sleep and training to activate readiness alerts.",
        type: "info",
      },
    ]);
  }

  if (notifications.length === 0) {
    notifications.push({
      id: "all_good",
      title: "All Good",
      message: "No alerts from the metrics logged so far today.",
      type: "success"
    });
  }

  res.json(notifications);
});

router.get("/coach", protect, requireRole("coach"), async (req, res) => {
  const links = (await listLinks({ coachId: req.user.sub })).filter(
    (link) => link.status === "active",
  );
  const linkedAthletes = (await Promise.all(
    links.map(async (link) => ({ link, athlete: await findUserById(link.athleteId) })),
  )).filter((entry) => hasUserRole(entry.athlete, "athlete"));
  const athletesList = linkedAthletes.map((entry) => entry.athlete);
  let workoutsList = [];
  let runningList = [];
  let sleepList = [];
  let goalsList = [];

  if (linkedAthletes.length > 0) {
    const { isDatabaseConnected } = require("../config/db");
    if (isDatabaseConnected()) {
    // Only linked athletes' records, in parallel, lean (was: four
    // sequential full-collection scans of every user).
    const athleteIds = linkedAthletes.map(({ athlete }) => String(athlete._id || athlete.id));
    const scoped = { athleteId: { $in: athleteIds } };
    [workoutsList, runningList, sleepList, goalsList] = await Promise.all([
      Workout.find(scoped).lean(),
      RunningData.find(scoped).lean(),
      SleepLog.find(scoped).lean(),
      Goal.find(scoped).lean(),
    ]);
    } else {
    workoutsList = workouts;
    runningList = runningSessions;
    sleepList = sleepLogs;
    goalsList = goals;
    }
  }

  const monitoredAthletes = athletesList.length;
  let flaggedAthletesCount = 0;
  let totalComplianceSum = 0;
  let complianceCount = 0;
  const notes = [];

  // Calculate readiness score for each athlete
  for (const { athlete, link } of linkedAthletes) {
    const athleteId = athlete._id ? String(athlete._id) : athlete.id;
    const performanceAccess = normalizePermissions(link.permissions, { performance: false, nutrition: false, biomarkers: false, medicalNotes: false }).performance;
    const athleteWorkouts = performanceAccess ? workoutsList.filter((w) => w.athleteId === athleteId) : [];
    const athleteSleep = performanceAccess ? sleepList.filter((s) => s.athleteId === athleteId) : [];
    const athleteGoals = performanceAccess ? goalsList.filter((g) => g.athleteId === athleteId) : [];

    // Sleep target (default 8)
    const sleepTarget = 8;

    // Use the same IST day windows as the athlete dashboard and reports.
    const today = new Date();
    const recentWorkouts = [-2, -1, 0].flatMap((offset) => filterRecordsForDay(athleteWorkouts, offset, today));
    const recentSleepLogs = [-2, -1, 0].flatMap((offset) => filterRecordsForDay(athleteSleep, offset, today));

    const readinessScore = performanceAccess && recentSleepLogs.length > 0 && recentWorkouts.length > 0
      ? calculateReadinessScore({
        recentSleepLogs,
        recentWorkouts,
        sleepTarget,
        windowDays: 3,
      })
      : null;

    const medicalAccess = normalizePermissions(link.permissions).medicalNotes;
    const hasInjury = medicalAccess && Boolean(athlete.profile?.recentInjuries && athlete.profile.recentInjuries.trim() !== "");
    const hasIllness = medicalAccess && Boolean(athlete.profile?.recentIllness && athlete.profile.recentIllness.trim() !== "");

    let isFlagged = false;
    if (readinessScore !== null && readinessScore < 70) {
      isFlagged = true;
      notes.push(`⚠️ ${athlete.name} has low readiness (${Math.round(readinessScore)}/100). Consider scheduling a recovery day.`);
    }
    if (hasInjury) {
      isFlagged = true;
      notes.push(`🚨 ${athlete.name} reported a recent injury: "${athlete.profile.recentInjuries}".`);
    }
    if (hasIllness) {
      isFlagged = true;
      notes.push(`🤒 ${athlete.name} reported a recent illness: "${athlete.profile.recentIllness}".`);
    }

    if (isFlagged) {
      flaggedAthletesCount++;
    }

    // Calculate Goal Compliance
    if (athleteGoals.length > 0) {
      const completedGoals = athleteGoals.filter(g => (g.currentValue || 0) >= (g.targetValue || 1)).length;
      const compliance = athleteGoals.reduce((sum, g) => sum + Math.min(100, Math.max(0, ((g.currentValue || 0) / (g.targetValue || 1)) * 100)), 0) / athleteGoals.length;
      totalComplianceSum += compliance;
      complianceCount++;

      if (completedGoals === athleteGoals.length && athleteGoals.length > 0) {
        notes.push(`🏆 ${athlete.name} completed all active goals!`);
      }
    }

    // Check if athlete hasn't logged a workout in 4 days
    const lastWorkoutDate = athleteWorkouts.reduce((max, w) => {
      const d = new Date(w.createdAt || w.loggedAt || 0);
      return d > max ? d : max;
    }, new Date(0));

    const daysSinceLastWorkout = (today.getTime() - lastWorkoutDate.getTime()) / (1000 * 3600 * 24);
    if (athleteWorkouts.length > 0 && daysSinceLastWorkout >= 4) {
      notes.push(`📅 ${athlete.name} has not logged a workout in ${Math.floor(daysSinceLastWorkout)} days.`);
    }
  }

  const averageCompliance = complianceCount > 0 ? Math.round(totalComplianceSum / complianceCount) : null;

  res.json({
    monitoredAthletes,
    flaggedAthletes: flaggedAthletesCount,
    averageCompliance,
    notes,
  });
});

module.exports = router;
