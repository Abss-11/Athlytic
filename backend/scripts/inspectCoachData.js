/* Read-only production inventory. It prints counts and index names only. */
const connectDatabase = require("../src/config/db");
const CoachAthleteLink = require("../src/models/CoachAthleteLink");
const CoachAccessAuditLog = require("../src/models/CoachAccessAuditLog");
const Goal = require("../src/models/Goal");

async function main() {
  const connected = await connectDatabase();
  if (!connected) throw new Error("MONGODB_URI is required for the production inventory.");

  const [linkIndexes, auditIndexes, pending, active, legacyPending, missingLookup, duplicatePending, duplicateActive, orphanGoals] = await Promise.all([
    CoachAthleteLink.collection.indexes(),
    CoachAccessAuditLog.collection.indexes(),
    CoachAthleteLink.countDocuments({ status: "pending" }),
    CoachAthleteLink.countDocuments({ status: "active" }),
    CoachAthleteLink.countDocuments({ status: "pending", inviteCode: { $exists: true }, inviteCodeHash: { $exists: false } }),
    CoachAthleteLink.countDocuments({
      status: "pending",
      $or: [
        { inviteCodeHash: { $exists: false } },
        { inviteCodeCiphertext: { $exists: false } },
      ],
    }),
    CoachAthleteLink.aggregate([
      { $match: { status: "pending" } },
      { $group: { _id: { coachId: "$coachId", invitedEmail: "$invitedEmail" }, count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
      { $count: "groups" },
    ]),
    CoachAthleteLink.aggregate([
      { $match: { status: "active" } },
      { $group: { _id: { coachId: "$coachId", athleteId: "$athleteId" }, count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
      { $count: "groups" },
    ]),
    Goal.countDocuments({ athleteId: { $exists: false } }),
  ]);

  console.log(JSON.stringify({
    linkIndexes: linkIndexes.map(({ name, key, unique, sparse, expireAfterSeconds, partialFilterExpression }) => ({ name, key, unique, sparse, expireAfterSeconds, partialFilterExpression })),
    auditIndexes: auditIndexes.map(({ name, key, unique, sparse }) => ({ name, key, unique, sparse })),
    counts: {
      pending,
      active,
      legacyPending,
      pendingMissingLookup: missingLookup,
      duplicatePendingGroups: duplicatePending[0]?.groups || 0,
      duplicateActiveGroups: duplicateActive[0]?.groups || 0,
      orphanGoals,
    },
  }, null, 2));
  process.exitCode = 0;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
