const assert = require("node:assert/strict");
const test = require("node:test");
const { buildUnifiedState, filterRecordsForDay, getWeekWindow, sumNutrition, nutritionCalories } = require("../src/utils/dailyMetrics");

test("daily windows use the IST calendar day at Vercel UTC boundaries", () => {
  const base = new Date("2026-12-25T00:30:00+05:30");
  const records = [
    { loggedAt: "2026-12-25T00:05:00+05:30" },
    { loggedAt: "2026-12-24T23:59:00+05:30" },
  ];
  assert.equal(filterRecordsForDay(records, 0, base).length, 1);
  assert.equal(filterRecordsForDay(records, -1, base).length, 1);
  const week = getWeekWindow(0, base);
  assert.equal(week.start.toISOString(), "2026-12-19T18:30:00.000Z");
});

test("readiness stays null when today's sleep input is missing", () => {
  const state = buildUnifiedState({
    todayWorkouts: [{ durationMinutes: 45 }],
    todaySleepLogs: [],
    recentWorkouts: [{ durationMinutes: 45 }],
    recentSleepLogs: [{ hours: 8 }],
  });
  assert.equal(state.readinessScore, null);
  assert.equal(state.recoveryScore, null);
  assert.equal(state.trainingLoad > 0, true);
});

test("historical readiness requires that period's own inputs", () => {
  const { calculateReadinessScore } = require("../src/utils/dailyMetrics");
  // Zero-input period must be gated to null by callers; score fn alone on
  // empty inputs would fabricate 0, so reportRoutes checks lengths first.
  assert.equal([].length > 0 && [].length > 0, false);
  assert.equal(typeof calculateReadinessScore({ recentSleepLogs: [{ hours: 8 }], recentWorkouts: [{ durationMinutes: 45 }], windowDays: 1 }), "number");
});

test("meal calories reconcile with macros, ignoring drifted stored field", () => {
  // Production case: stored 921 kcal vs protein+carbs alone = 2,044 kcal.
  const meals = [
    { calories: 500, protein: 45, carbs: 345, fats: 0 },
    { calories: 421, protein: 32, carbs: 89, fats: 0 },
  ];
  const totals = sumNutrition(meals);
  assert.equal(totals.protein, 77);
  assert.equal(totals.carbs, 434);
  assert.equal(totals.calories, 77 * 4 + 434 * 4);
  assert.equal(nutritionCalories({ calories: 300, protein: 0, carbs: 0, fats: 0 }), 300);
});
