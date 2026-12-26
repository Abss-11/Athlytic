const mongoose = require("mongoose");

const profileSchema = new mongoose.Schema(
  {
    sport: String,
    age: Number,
    weight: Number,
    height: Number,
    bodyFatPercent: Number,
    sex: String,
    activityLevel: String,
    goalType: String,
    dietaryPreference: String,
    allergies: [String],
    recentIllness: String,
    recentInjuries: String,
    medicalNotes: String,
    goalsSummary: String,
    coachFeedback: String,
    coachNotes: String,
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ["athlete", "coach"], required: true },
    // Keep one account per email while allowing the account to enter both workspaces.
    roles: [{ type: String, enum: ["athlete", "coach"] }],
    isDemo: { type: Boolean, default: false, index: true },
    demoSeedVersion: Number,
    profile: profileSchema,
    lastLoginAt: Date,
    loginCount: { type: Number, default: 0, min: 0 },
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpiresAt: Date,
  },
  { timestamps: true }
);

userSchema.index({ role: 1, createdAt: -1 });
userSchema.index({ passwordResetTokenHash: 1 }, { unique: true, sparse: true });

module.exports = mongoose.models.User || mongoose.model("User", userSchema);
