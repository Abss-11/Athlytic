const mongoose = require("mongoose");

const communityPostSchema = new mongoose.Schema(
  {
    athleteId: { type: String, required: true },
    athlete: { type: String, required: true },
    content: { type: String, required: true },
    likes: { type: Number, default: 0 },
  },
  { timestamps: true }
);

communityPostSchema.index({ createdAt: -1 });

communityPostSchema.index({ athleteId: 1, createdAt: -1 });

module.exports = mongoose.models.CommunityPost || mongoose.model("CommunityPost", communityPostSchema);
