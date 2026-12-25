const mongoose = require("mongoose");

const goalSchema = new mongoose.Schema(
  {
    athleteId: { type: String, required: true },
    title: { type: String, required: true },
    category: {
      type: String,
      enum: ["protein", "calories", "gym", "running", "bodyWeight", "strength"],
      required: true,
    },
    targetValue: Number,
    currentValue: Number,
    unit: String,
    deadline: Date,
    source: { type: String, enum: ["athlete", "coach"], default: "athlete" },
    assignedByCoachId: { type: String },
  },
  { timestamps: true }
);

goalSchema.index({ athleteId: 1, deadline: 1 });

module.exports = mongoose.models.Goal || mongoose.model("Goal", goalSchema);
