const mongoose = require("mongoose");

const coachAccessAuditLogSchema = new mongoose.Schema(
  {
    coachId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    athleteId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    invitedEmail: { type: String, lowercase: true, trim: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    actorRole: { type: String, enum: ["athlete", "coach", "system"] },
    action: {
      type: String,
      enum: [
        "view_biomarkers",
        "view_medical_notes",
        "invite_created",
        "invite_resent",
        "invite_accepted",
        "invite_declined",
        "link_revoked_by_coach",
        "link_revoked_by_athlete",
        "scope_changed",
      ],
      required: true,
    },
    linkId: { type: mongoose.Schema.Types.ObjectId, ref: "CoachAthleteLink", required: true },
    auditKey: { type: String, unique: true, sparse: true },
    requestId: { type: String },
    details: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true }
);

coachAccessAuditLogSchema.index({ athleteId: 1, createdAt: -1 });
coachAccessAuditLogSchema.index({ coachId: 1, createdAt: -1 });

module.exports = mongoose.models.CoachAccessAuditLog || mongoose.model("CoachAccessAuditLog", coachAccessAuditLogSchema);
