function toDate(value) {
  if (!value) {
    return null;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date;
}

const INDIA_TIME_ZONE = "Asia/Kolkata";
const DAY_MS = 24 * 60 * 60 * 1000;

function getIndiaDateParts(date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: INDIA_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  return Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)]));
}

function getStartOfDay(date) {
  const { year, month, day } = getIndiaDateParts(date);
  // Mongo dates are absolute instants; this is midnight of the IST calendar day.
  return new Date(Date.UTC(year, month - 1, day) - (5 * 60 + 30) * 60 * 1000);
}

function getEndOfDay(date) {
  return new Date(getStartOfDay(date).getTime() + DAY_MS - 1);
}

function getDayWindow(offset = 0, baseDate = new Date()) {
  const start = getStartOfDay(baseDate);
  start.setUTCDate(start.getUTCDate() + offset);
  const end = new Date(start.getTime() + DAY_MS - 1);
  return { start, end };
}

function getWeekWindow(weekOffset = 0, baseDate = new Date()) {
  const start = getStartOfDay(baseDate);
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: INDIA_TIME_ZONE, weekday: "short" }).format(baseDate);
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekday);
  start.setUTCDate(start.getUTCDate() - day + weekOffset * 7);
  const end = new Date(start.getTime() + DAY_MS * 7 - 1);
  return { start, end };
}

function pickRecordDate(record) {
  return toDate(record.loggedAt || record.createdAt || record.updatedAt);
}

function filterRecordsForWindow(records, window) {
  return records.filter((record) => {
    const recordDate = pickRecordDate(record);
    return recordDate && recordDate >= window.start && recordDate <= window.end;
  });
}

function filterRecordsForDay(records, offset = 0, baseDate = new Date()) {
  return filterRecordsForWindow(records, getDayWindow(offset, baseDate));
}

function filterRecordsForWeek(records, weekOffset = 0, baseDate = new Date()) {
  return filterRecordsForWindow(records, getWeekWindow(weekOffset, baseDate));
}

// Canonical meal calories: when macros are recorded, calories are derived
// from them (4/4/9) so every surface reconciles. The stored calories field
// can drift from macros (e.g. 921 kcal stored vs 2,044 kcal of P+C), which
// made Reports contradict the dashboard macro trends. Stored calories are
// only a fallback for macro-less entries.
function nutritionCalories(record) {
  const macroCalories = (record.protein || 0) * 4 + (record.carbs || 0) * 4 + (record.fats || 0) * 9;
  return macroCalories > 0 ? macroCalories : (record.calories || 0);
}

function sumNutrition(records) {
  return records.reduce(
    (accumulator, record) => ({
      protein: accumulator.protein + (record.protein || 0),
      carbs: accumulator.carbs + (record.carbs || 0),
      fats: accumulator.fats + (record.fats || 0),
      calories: accumulator.calories + nutritionCalories(record),
      waterLiters: accumulator.waterLiters + (record.waterLiters || 0),
    }),
    { protein: 0, carbs: 0, fats: 0, calories: 0, waterLiters: 0 }
  );
}

function sumRunningDistance(records) {
  return records.reduce((distance, record) => distance + (record.distanceKm || 0), 0);
}

function sumWorkoutDuration(records) {
  return records.reduce((duration, record) => duration + (record.durationMinutes || 0), 0);
}

function getWorkoutSetStats(record) {
  if (!record || typeof record !== "object") {
    return {
      totalSets: 0,
      totalSetWeightKg: 0,
      totalVolumeKg: 0,
    };
  }

  if (Array.isArray(record.exercises) && record.exercises.length > 0) {
    return record.exercises.reduce(
      (accumulator, exercise) => {
        const setLogs = Array.isArray(exercise?.setLogs) ? exercise.setLogs : [];
        const hasSetLogs = setLogs.length > 0;
        const sets = hasSetLogs ? setLogs.length : Number(exercise?.sets) || 0;
        const totalReps = hasSetLogs
          ? setLogs.reduce((sum, setLog) => sum + (Number(setLog?.reps) || 0), 0)
          : (Number(exercise?.reps) || 0) * sets;
        const totalSetWeight = hasSetLogs
          ? setLogs.reduce((sum, setLog) => sum + (Number(setLog?.weightLifted) || 0), 0)
          : sets * (Number(exercise?.weightLifted) || 0);
        const totalVolume = hasSetLogs
          ? setLogs.reduce(
              (sum, setLog) => sum + (Number(setLog?.reps) || 0) * (Number(setLog?.weightLifted) || 0),
              0
            )
          : (Number(exercise?.weightLifted) || 0) * totalReps;
        return {
          totalSets: accumulator.totalSets + sets,
          totalSetWeightKg: accumulator.totalSetWeightKg + totalSetWeight,
          totalVolumeKg: accumulator.totalVolumeKg + totalVolume,
        };
      },
      { totalSets: 0, totalSetWeightKg: 0, totalVolumeKg: 0 }
    );
  }

  const sets = Number(record.sets) || 0;
  const reps = Number(record.reps) || 0;
  const weight = Number(record.weightLifted) || 0;

  return {
    totalSets: sets,
    totalSetWeightKg: sets * weight,
    totalVolumeKg: sets * reps * weight,
  };
}

function getWorkoutVolume(record) {
  return getWorkoutSetStats(record).totalVolumeKg;
}

function sumWorkoutVolume(records) {
  return records.reduce((volume, record) => volume + getWorkoutVolume(record), 0);
}

function calculateAverageSetWeight(records) {
  const aggregate = records.reduce(
    (accumulator, record) => {
      const stats = getWorkoutSetStats(record);
      return {
        totalSets: accumulator.totalSets + stats.totalSets,
        totalSetWeightKg: accumulator.totalSetWeightKg + stats.totalSetWeightKg,
      };
    },
    { totalSets: 0, totalSetWeightKg: 0 }
  );

  if (aggregate.totalSets <= 0) {
    return 0;
  }

  return round(aggregate.totalSetWeightKg / aggregate.totalSets);
}

function sumWeightLifted(records) {
  return sumWorkoutVolume(records);
}

function sumSleepHours(records) {
  return records.reduce((hours, record) => hours + (record.hours || 0), 0);
}

function round(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function clampScore(value) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function calculatePerformanceScore({ protein, calories, workoutCount, runningDistanceKm, sleepHours, targets = {} }) {
  const proteinTarget = targets.protein || 0;
  const calorieTarget = targets.calories || 0;
  const runningTarget = targets.runningDistanceKm || 5;
  const sleepTarget = targets.sleepHours || 8;

  const proteinScore = Math.min((protein / proteinTarget) * 100, 100);
  const calorieScore = Math.min((calories / calorieTarget) * 100, 100);
  const workoutScore = Math.min(workoutCount * 40, 100);
  const runningScore = Math.min((runningDistanceKm / runningTarget) * 100, 100);
  const sleepScore = Math.min((sleepHours / sleepTarget) * 100, 100);

  return clampScore((proteinScore + calorieScore + workoutScore + runningScore + sleepScore) / 5);
}

function calculateReadinessScore({ recentSleepLogs = [], recentWorkouts = [], sleepTarget = 8, windowDays = 3 }) {
  const totalSleep = sumSleepHours(recentSleepLogs);
  const avgSleep = totalSleep / windowDays;

  const intensityMap = { low: 0.5, moderate: 1, high: 1.5 };

  const workoutLoad = recentWorkouts.reduce((acc, w) => {
    const factor = intensityMap[w.intensity?.toLowerCase()] || 1;
    const duration = w.durationMinutes || 45;
    return acc + (duration * factor);
  }, 0);

  const sleepScore = Math.min((avgSleep / sleepTarget) * 100, 100);

  const rawLoadPenalty = Math.max(0, (workoutLoad - 150) * 0.1);
  const loadPenalty = rawLoadPenalty * (1 - (sleepScore / 200));

  return clampScore(sleepScore - loadPenalty);
}

function calculateTrainingLoad({ workouts = [], runningSessions = [] }) {
  const intensityMap = { low: 0.5, moderate: 1, high: 1.5 };
  const workoutLoad = workouts.reduce((total, workout) => {
    const factor = intensityMap[workout.intensity?.toLowerCase()] || 1;
    return total + (Number(workout.durationMinutes) || 0) * factor;
  }, 0);
  const runningLoad = runningSessions.reduce((total, run) => total + (Number(run.distanceKm) || 0) * 4, 0);

  return Math.min(100, Math.round((workoutLoad / 90) * 60 + (runningLoad / 40) * 40));
}

function getSignalCoverage({ workouts = [], nutritionLogs = [], runningSessions = [], sleepLogs = [], goals = [] }) {
  const signals = {
    workouts: workouts.length > 0,
    meals: nutritionLogs.length > 0,
    runs: runningSessions.length > 0,
    sleep: sleepLogs.length > 0,
    goals: goals.length > 0,
  };
  const signalCount = Object.values(signals).filter(Boolean).length;

  return {
    signals,
    signalCount,
    hasAny: signalCount > 0,
    hasMinimum: signalCount >= 2,
    missing: Object.entries(signals)
      .filter(([, hasRecords]) => !hasRecords)
      .map(([key]) => key),
  };
}

function buildUnifiedState({
  todayNutrition = [],
  todayWorkouts = [],
  todayRunningSessions = [],
  todaySleepLogs = [],
  recentWorkouts = [],
  recentSleepLogs = [],
  goals = [],
  targets = {},
}) {
  const coverage = getSignalCoverage({
    workouts: todayWorkouts,
    nutritionLogs: todayNutrition,
    runningSessions: todayRunningSessions,
    sleepLogs: todaySleepLogs,
    goals,
  });
  const nutrition = sumNutrition(todayNutrition);
  const sleepHours = round(sumSleepHours(todaySleepLogs));
  const runningDistanceKm = round(sumRunningDistance(todayRunningSessions));
  const workoutDuration = round(sumWorkoutDuration(todayWorkouts));
  const sleepScore = todaySleepLogs.length > 0
    ? clampScore((sleepHours / (targets.sleepHours || 8)) * 100)
    : null;
  const trainingLoad = todayWorkouts.length > 0 || todayRunningSessions.length > 0
    ? calculateTrainingLoad({ workouts: todayWorkouts, runningSessions: todayRunningSessions })
    : null;
  // A readiness score is actionable only when today's sleep and training
  // inputs are both present. Recent records remain the calculation window,
  // but they cannot mask a missing current-day signal in the UI.
  const readinessScore = todayWorkouts.length > 0 && todaySleepLogs.length > 0 && recentWorkouts.length > 0 && recentSleepLogs.length > 0
    ? calculateReadinessScore({
      recentSleepLogs,
      recentWorkouts,
      sleepTarget: targets.sleepHours,
      windowDays: 3,
    })
    : null;
  // Readiness is the canonical signal. Keep the legacy response key as an alias
  // so older clients cannot display a conflicting second score.
  const performanceScore = readinessScore;

  return {
    status: coverage.hasAny ? "tracking" : "not_enough_data",
    message: coverage.hasAny
      ? null
      : "Not enough data — log a meal, workout, run, sleep entry, or goal to activate this signal.",
    coverage,
    performanceScore,
    readinessScore,
    recoveryScore: readinessScore,
    sleepScore,
    trainingLoad,
    // Body Battery and HRV require a connected wearable; logged sleep/training is not a substitute.
    bodyBatteryScore: null,
    hasWearableData: false,
    sleepHours,
    workoutDuration,
    runningDistanceKm,
  };
}

function buildLastNDaySeries(records, numberOfDays, getValue, baseDate = new Date()) {
  const labels = [];
  const values = [];

  for (let offset = -(numberOfDays - 1); offset <= 0; offset += 1) {
    const window = getDayWindow(offset, baseDate);
    const dayRecords = filterRecordsForWindow(records, window);
    labels.push(new Intl.DateTimeFormat("en-US", { timeZone: INDIA_TIME_ZONE, weekday: "short" }).format(window.start));
    values.push(round(getValue(dayRecords)));
  }

  return { labels, values };
}

function buildYesterdayDeltaText(todayValue, yesterdayValue, unit = "") {
  const difference = round(todayValue - yesterdayValue);
  if (difference > 0) {
    return `+${difference}${unit} vs yesterday`;
  }
  if (difference < 0) {
    return `${difference}${unit} vs yesterday`;
  }
  return `No change vs yesterday`;
}

module.exports = {
  getWeekWindow,
  filterRecordsForDay,
  filterRecordsForWeek,
  sumNutrition,
  nutritionCalories,
  sumRunningDistance,
  sumWorkoutDuration,
  calculateAverageSetWeight,
  sumWorkoutVolume,
  sumWeightLifted,
  sumSleepHours,
  calculatePerformanceScore,
  calculateReadinessScore,
  calculateTrainingLoad,
  getSignalCoverage,
  buildUnifiedState,
  buildLastNDaySeries,
  buildYesterdayDeltaText,
  round,
};
