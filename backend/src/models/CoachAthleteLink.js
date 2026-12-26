const mongoose = require("mongoose");

const permissionsSchema = new mongoose.Schema(
  {
    performance: { type: Boolean, default: true },
    nutrition: { type: Boolean, default: false },
    biomarkers: { type: Boolean, default: false },
    medicalNotes: { type: Boolean, default: false },
  },
  { _id: false }
);

const coachAthleteLinkSchema = new mongoose.Schema(
  {
    coachId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    // Pending invites may exist before the recipient creates an athlete workspace.
    athleteId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    invitedEmail: { type: String, required: true, lowercase: true, trim: true },
    status: { type: String, enum: ["pending", "active", "revoked"], required: true, default: "pending" },
    // New invites use a hash for lookup and an encrypted copy so the coach can
    // still copy the active invite URL after a page reload.
    inviteCodeHash: { type: String },
    inviteCodeCiphertext: { type: String },
    // Legacy links may still have this field; new writes do not populate it.
    inviteCode: { type: String, unique: true, sparse: true },
    inviteExpiresAt: { type: Date },
    permissions: { type: permissionsSchema, default: () => ({}) },
    requestedPermissions: { type: permissionsSchema, default: () => ({}) },
  },
  { timestamps: true }
);

coachAthleteLinkSchema.index(
  { coachId: 1, athleteId: 1 },
  {
    name: "coach_athlete_active_unique",
    unique: true,
    partialFilterExpression: { athleteId: { $exists: true }, status: "active" },
  },
);
coachAthleteLinkSchema.index(
  { inviteExpiresAt: 1 },
  { expireAfterSeconds: 0, partialFilterExpression: { status: "pending" } },
);
coachAthleteLinkSchema.index({ inviteCodeHash: 1 }, { unique: true, sparse: true });
coachAthleteLinkSchema.index(
  { coachId: 1, invitedEmail: 1 },
  {
    name: "coach_invited_email_pending_unique",
    unique: true,
    partialFilterExpression: { status: "pending" },
  },
);
coachAthleteLinkSchema.index({ invitedEmail: 1, status: 1 });
coachAthleteLinkSchema.index({ coachId: 1, status: 1, updatedAt: -1 });
coachAthleteLinkSchema.index({ athleteId: 1, status: 1, updatedAt: -1 });

module.exports = mongoose.models.CoachAthleteLink || mongoose.model("CoachAthleteLink", coachAthleteLinkSchema);
