const mongoose = require("mongoose");

// One wearable OAuth connection per athlete per provider. Tokens are stored
// only as AES-256-GCM ciphertext (see utils/wearables.js) and are never
// selected by default or returned to the browser.
const wearableConnectionSchema = new mongoose.Schema(
  {
    athleteId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    provider: { type: String, enum: ["strava", "fitbit"], required: true },
    providerUserId: String,
    providerName: String,
    scope: String,
    accessTokenCiphertext: { type: String, select: false },
    refreshTokenCiphertext: { type: String, select: false },
    tokenExpiresAt: Date,
    connectedAt: { type: Date, default: Date.now },
    lastSyncAt: Date,
  },
  { timestamps: true }
);

wearableConnectionSchema.index({ athleteId: 1, provider: 1 }, { unique: true });

module.exports = mongoose.models.WearableConnection
  || mongoose.model("WearableConnection", wearableConnectionSchema);
