const mongoose = require("mongoose");

const coachAccessAuditLogSchema = new mongoose.Schema(
  {
    coachId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    athleteId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    action: { type: String, enum: ["view_biomarkers", "view_medical_notes"], required: true },
    linkId: { type: mongoose.Schema.Types.ObjectId, ref: "CoachAthleteLink", required: true },
    requestId: { type: String },
  },
  { timestamps: true }
);

coachAccessAuditLogSchema.index({ athleteId: 1, createdAt: -1 });
coachAccessAuditLogSchema.index({ coachId: 1, createdAt: -1 });

module.exports = mongoose.models.CoachAccessAuditLog || mongoose.model("CoachAccessAuditLog", coachAccessAuditLogSchema);
