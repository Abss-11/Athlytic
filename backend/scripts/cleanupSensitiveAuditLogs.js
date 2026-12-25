/*
 * Dry-run by default. This script never prints document contents or identifiers.
 * Apply mode requires an operator-confirmed backup and only marks rows from the
 * known coach-overview path; unverifiable legacy rows are reported as ambiguous.
 */
const connectDatabase = require("../src/config/db");
const CoachAccessAuditLog = require("../src/models/CoachAccessAuditLog");

async function main() {
  const apply = process.argv.includes("--apply");
  if (apply && process.env.BACKUP_CONFIRMED !== "1") {
    throw new Error("Refusing apply mode until BACKUP_CONFIRMED=1 is set after a database backup.");
  }

  await connectDatabase();
  const sensitiveFilter = { action: { $in: ["view_biomarkers", "view_medical_notes"] } };
  const knownFaultyFilter = {
    ...sensitiveFilter,
    "details.source": "coach_overview",
    "details.invalidated": { $ne: true },
  };
  const ambiguousFilter = {
    ...sensitiveFilter,
    "details.auditVersion": { $ne: 2 },
    "details.invalidated": { $ne: true },
  };

  const [knownFaultyCount, ambiguousCount] = await Promise.all([
    CoachAccessAuditLog.countDocuments(knownFaultyFilter),
    CoachAccessAuditLog.countDocuments(ambiguousFilter),
  ]);

  let markedCount = 0;
  if (apply && knownFaultyCount > 0) {
    const result = await CoachAccessAuditLog.updateMany(knownFaultyFilter, {
      $set: {
        "details.invalidated": true,
        "details.invalidReason": "Known pre-consent coach overview audit path",
        "details.invalidatedAt": new Date(),
      },
    });
    markedCount = result.modifiedCount || 0;
  }

  console.log(JSON.stringify({
    mode: apply ? "apply" : "dry-run",
    knownFaultyCandidateCount: knownFaultyCount,
    ambiguousLegacyCount: ambiguousCount,
    markedCount,
    note: "Ambiguous legacy rows are not modified. Current API hides unverifiable sensitive-view rows from trusted history.",
  }));
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
