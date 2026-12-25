// No demo users are bundled. Development fallback storage starts empty and
// only contains accounts created through the real registration flow.
const sampleUsers = [];

const workouts = [
];

const nutritionLogs = [
];

const runningSessions = [
];

const sleepLogs = [
];

const goals = [
];

const achievements = [
];

const communityPosts = [
];

const dashboardSummary = {
  athlete: {
    performanceScore: 0,
    waterLiters: 0,
    sleepHours: 0,
    weeklyWorkoutSummary: {
      sessions: 0,
      totalMinutes: 0,
      runningKm: 0,
    },
    aiInsights: [],
  },
  coach: {
    monitoredAthletes: 0,
    flaggedAthletes: 0,
    averageCompliance: 0,
    notes: [],
  },
};

module.exports = {
  sampleUsers,
  workouts,
  nutritionLogs,
  runningSessions,
  sleepLogs,
  goals,
  achievements,
  communityPosts,
  dashboardSummary,
};
