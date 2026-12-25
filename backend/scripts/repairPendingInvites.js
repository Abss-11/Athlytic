/*
 * Dry-run by default. It repairs only pending invite lookup fields and never
 * prints invite codes, email addresses, identifiers, or document contents.
 * Apply mode requires an operator-confirmed backup.
 */
const crypto = require("crypto");
const connectDatabase = require("../src/config/db");
const CoachAthleteLink = require("../src/models/CoachAthleteLink");
const { buildInviteLookupFields, getStoredInviteCode } = require("../src/utils/coachAccess");

async function main() {
  const apply = process.argv.includes("--apply");
  if (apply && process.env.BACKUP_CONFIRMED !== "1") {
    throw new Error("Refusing apply mode until BACKUP_CONFIRMED=1 is set after a database backup.");
  }

  const connected = await connectDatabase();
  if (!connected) throw new Error("MONGODB_URI is required for the invite repair.");

  const pending = await CoachAthleteLink.find({ status: "pending" }).lean();
  let alreadyModern = 0;
  let repairableLegacy = 0;
  let regenerated = 0;
  let applied = 0;

  for (const link of pending) {
    const storedCode = getStoredInviteCode(link);
    const needsRepair = !link.inviteCodeHash || !link.inviteCodeCiphertext || Boolean(link.inviteCode);
    if (!needsRepair) {
      alreadyModern += 1;
      continue;
    }

    repairableLegacy += 1;
    const inviteCode = storedCode || crypto.randomBytes(24).toString("base64url");
    if (!storedCode) regenerated += 1;
    if (apply) {
      const result = await CoachAthleteLink.updateOne(
        { _id: link._id, status: "pending" },
        {
          $set: buildInviteLookupFields(inviteCode, link),
          $unset: { inviteCode: 1 },
        },
      );
      applied += result.modifiedCount || 0;
    }
  }

  console.log(JSON.stringify({
    mode: apply ? "apply" : "dry-run",
    pendingCount: pending.length,
    alreadyModern,
    repairableLegacy,
    regenerated,
    applied,
    note: "Invite codes and record identifiers are intentionally omitted.",
  }));
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
