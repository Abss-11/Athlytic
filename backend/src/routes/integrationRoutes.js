const express = require("express");
const { protect } = require("../middleware/auth");
const WearableConnection = require("../models/WearableConnection");
const {
  PROVIDERS, getProvider, providerConfig, buildAuthorizationUrl,
  verifyState, exchangeCode, encryptToken, appBaseUrl,
} = require("../utils/wearables");
const { isSentryConfigured } = require("../utils/sentry");

const router = express.Router();
const comingSoonProviders = new Set(["apple_health", "garmin", "whoop", "oura"]);

function userId(req) {
  return req.user?.sub || req.user?.id || req.user?._id;
}

async function connectionMap(athleteId) {
  try {
    const rows = await WearableConnection.find({ athleteId }).lean();
    return new Map(rows.map((r) => [r.provider, r]));
  } catch {
    return new Map();
  }
}

router.get("/", protect, async (req, res) => {
  const connected = await connectionMap(userId(req));
  const providers = Object.values(PROVIDERS).map((provider) => {
    const cfg = providerConfig(provider);
    const row = connected.get(provider.id);
    return {
      id: provider.id,
      name: provider.name,
      metrics: provider.metrics,
      configured: cfg.configured,
      connected: Boolean(row),
      providerName: row?.providerName || "",
      connectedAt: row?.connectedAt || null,
      lastSyncAt: row?.lastSyncAt || null,
      importLive: false,
    };
  });
  res.json({ providers, sentryConfigured: isSentryConfigured() });
});

router.get("/:provider/connect", protect, (req, res) => {
  const provider = getProvider(req.params.provider);
  if (!provider) return res.status(400).json({ message: "Unsupported integration provider." });
  if (req.user?.isDemo) return res.status(403).json({ message: "Demo workspace is read-only. Create a free account to connect a wearable." });
  const authorizationUrl = buildAuthorizationUrl(provider, { userId: userId(req) });
  if (!authorizationUrl) {
    return res.status(503).json({
      message: `${provider.name} connection is not set up yet. The free ${provider.name} developer app credentials still need to be added in hosting settings.`,
      configured: false,
    });
  }
  return res.json({ authorizationUrl });
});

router.get("/:provider/callback", async (req, res) => {
  const provider = getProvider(req.params.provider);
  const base = appBaseUrl() || "";
  const fail = (reason) => res.redirect(`${base}/integrations?error=${encodeURIComponent(reason)}`);
  if (!provider) return fail("unsupported_provider");
  if (req.query.error) return fail("authorization_denied");
  const state = verifyState(req.query.state, provider.id);
  if (!state || !req.query.code) return fail("invalid_or_expired_state");
  try {
    const tokens = await exchangeCode(provider, req.query.code);
    await WearableConnection.findOneAndUpdate(
      { athleteId: state.sub, provider: provider.id },
      {
        athleteId: state.sub,
        provider: provider.id,
        providerUserId: tokens.providerUserId,
        providerName: tokens.providerName,
        scope: tokens.scope,
        accessTokenCiphertext: encryptToken(tokens.accessToken),
        refreshTokenCiphertext: encryptToken(tokens.refreshToken),
        tokenExpiresAt: tokens.expiresAt,
        connectedAt: new Date(),
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return res.redirect(`${base}/integrations?connected=${provider.id}`);
  } catch {
    return fail("connection_failed");
  }
});

router.delete("/:provider", protect, async (req, res) => {
  const provider = getProvider(req.params.provider);
  if (!provider) return res.status(400).json({ message: "Unsupported integration provider." });
  await WearableConnection.deleteOne({ athleteId: userId(req), provider: provider.id }).catch(() => null);
  return res.json({ message: `${provider.name} disconnected.` });
});

router.post("/sync/:provider", protect, async (req, res) => {
  const provider = getProvider(req.params.provider);
  if (provider) {
    const cfg = providerConfig(provider);
    if (!cfg.configured) {
      return res.status(503).json({ message: `${provider.name} is not set up yet. No records were imported.` });
    }
    const connected = await connectionMap(userId(req));
    if (!connected.has(provider.id)) {
      return res.status(409).json({ message: `Connect ${provider.name} first. No records were imported.` });
    }
    return res.status(501).json({
      message: `${provider.name} is connected. Data import is not live yet, so no records were imported.`,
    });
  }
  if (!comingSoonProviders.has(req.params.provider)) {
    return res.status(400).json({ message: "Unsupported integration provider." });
  }
  return res.status(501).json({
    message: `${req.params.provider} integration is coming soon. No records were imported.`,
  });
});

module.exports = router;
