function isActiveGoal(goal, now = new Date()) {
  const currentValue = Number(goal.currentValue ?? 0);
  const targetValue = Number(goal.targetValue);
  if (!Number.isFinite(targetValue) || targetValue <= 0 || currentValue >= targetValue) {
    return false;
  }
  if (!goal.deadline) return true;
  const deadline = new Date(goal.deadline);
  if (Number.isNaN(deadline.getTime())) return false;
  // Deadlines are IST calendar days; keep the goal active through that day.
  const istDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(deadline);
  const todayIst = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
  return istDay >= todayIst;
}

module.exports = { isActiveGoal };
