const assert = require("node:assert/strict");
const test = require("node:test");
const { filterRecordsForDay, getWeekWindow } = require("../src/utils/dailyMetrics");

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
