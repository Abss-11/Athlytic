const express = require("express");
const { goals, achievements } = require("../data/sampleData");
const { protect, requireRole } = require("../middleware/auth");
const Goal = require("../models/Goal");
const Achievement = require("../models/Achievement");
const { createRecord, listRecords, updateRecord } = require("../utils/persistence");
const { validateGoalInput } = require("../utils/requestValidation");

const router = express.Router();
router.use(protect);

function filterByAthlete(records, athleteId) {
  return records.filter((record) => record.athleteId === athleteId);
}

function isActiveGoal(goal, now = new Date()) {
  const currentValue = Number(goal.currentValue ?? 0);
  const targetValue = Number(goal.targetValue);
  if (!Number.isFinite(targetValue) || currentValue >= targetValue) {
    return false;
  }

  if (!goal.deadline) {
    return true;
  }

  const deadline = new Date(goal.deadline);
  if (Number.isNaN(deadline.getTime())) {
    return false;
  }

  deadline.setHours(23, 59, 59, 999);
  return deadline >= now;
}

router.get("/", async (req, res) => {
  const goalRecords = await listRecords({ model: Goal, fallback: goals });
  const achievementRecords = await listRecords({ model: Achievement, fallback: achievements });
  res.json({
    goals: filterByAthlete(goalRecords, req.user.sub).map((goal) => ({
      ...goal,
      isActive: isActiveGoal(goal),
    })),
    achievements: filterByAthlete(achievementRecords, req.user.sub),
  });
});

router.post("/", async (req, res) => {
  const validation = validateGoalInput(req.body);
  if (!validation.isValid) {
    return res.status(400).json({ message: "Goal input validation failed.", errors: validation.errors });
  }

  const entry = await createRecord({
    model: Goal,
    fallback: goals,
    payload: { ...validation.data, athleteId: req.user.sub, currentValue: validation.data.currentValue ?? 0 },
    transform: (payload, length) => ({
      id: `goal-${length + 1}`,
      ...payload,
    }),
  });

  return res.status(201).json(entry);
});

router.put("/:id/progress", requireRole("athlete"), async (req, res) => {
  const records = await listRecords({ model: Goal, fallback: goals, filter: { athleteId: req.user.sub } });
  const entry = records.find((goal) => String(goal.id) === String(req.params.id));
  if (!entry) {
    return res.status(404).json({ message: "Goal not found." });
  }

  const currentValue = Number(req.body?.currentValue);
  if (!Number.isFinite(currentValue) || currentValue < 0 || currentValue > 100000) {
    return res.status(400).json({ message: "Progress must be a number between 0 and 100000." });
  }

  const updated = await updateRecord({ model: Goal, fallback: goals, id: entry.id, payload: { currentValue } });
  return res.json({ ...updated, isActive: isActiveGoal(updated) });
});

module.exports = router;
