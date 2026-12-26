// Strava + Fitbit OAuth scaffolding. Free provider APIs; inert until the
// operator creates a (free) developer app with each provider and sets the
// client id/secret in the hosting environment. Secrets never reach the
// browser: authorization starts from an authenticated API call, the OAuth
// `state` is HMAC-signed + short-lived, and tokens are stored AES-256-GCM
// encrypted. Data import/sync is a deliberate next step and is reported
// honestly as not-yet-importing until mapping is built and verified.
const crypto = require("crypto");
const { config } = require("../config/env");

const PROVIDERS = {
  strava: {
    id: "strava",
    name: "Strava",
    authorizeUrl: "https://www.strava.com/oauth/authorize",
    tokenUrl: "https://www.strava.com/oauth/token",
    scopes: "read,activity:read_all,profile:read_all",
    scopeSeparator: ",",
    extraAuthorizeParams: { approval_prompt: "auto", response_type: "code" },
    clientIdEnv: "STRAVA_CLIENT_ID",
    clientSecretEnv: "STRAVA_CLIENT_SECRET",
    redirectUriEnv: "STRAVA_REDIRECT_URI",
    metrics: ["Activities", "Runs", "Profile"],
  },
  fitbit: {
    id: "fitbit",
    name: "Fitbit",
    authorizeUrl: "https://www.fitbit.com/oauth2/authorize",
    tokenUrl: "https://api.fitbit.com/oauth2/token",
    scopes: "activity heartrate sleep profile",
    scopeSeparator: " ",
    extraAuthorizeParams: { response_type: "code" },
    clientIdEnv: "FITBIT_CLIENT_ID",
    clientSecretEnv: "FITBIT_CLIENT_SECRET",
    redirectUriEnv: "FITBIT_REDIRECT_URI",
    metrics: ["Activity", "Heart rate", "Sleep"],
  },
};

function getProvider(id) {
  return PROVIDERS[String(id || "").toLowerCase()] || null;
}

function appBaseUrl(env = process.env) {
  const raw = env.APP_URL || env.FRONTEND_URL || (env.VERCEL_URL ? `https://${env.VERCEL_URL}` : "");
  return String(raw || "").replace(/\/+$/, "");
}

function providerConfig(provider, env = process.env) {
  const clientId = String(env[provider.clientIdEnv] || "").trim();
  const clientSecret = String(env[provider.clientSecretEnv] || "").trim();
  const redirectUri = String(env[provider.redirectUriEnv] || "").trim()
    || (appBaseUrl(env) ? `${appBaseUrl(env)}/api/integrations/${provider.id}/callback` : "");
  return { clientId, clientSecret, redirectUri, configured: Boolean(clientId && clientSecret && redirectUri) };
}

function stateSecret(env = process.env) {
  return env.INTEGRATION_ENCRYPTION_KEY || config.jwtSecret || "athlytic-dev-secret";
}

// Signed, expiring state binds the callback to the Athlytic user who started
// the flow (CSRF protection) without server-side session storage.
function signState({ userId, provider }, env = process.env, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({
    sub: String(userId), provider, nonce: crypto.randomBytes(12).toString("base64url"),
    exp: Math.floor(now / 1000) + 10 * 60,
  })).toString("base64url");
  const sig = crypto.createHmac("sha256", stateSecret(env)).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyState(state, provider, env = process.env, now = Date.now()) {
  try {
    const [payload, sig] = String(state || "").split(".");
    if (!payload || !sig) return null;
    const expected = crypto.createHmac("sha256", stateSecret(env)).update(payload).digest("base64url");
    const a = Buffer.from(sig); const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (data.provider !== provider || !data.sub || data.exp < Math.floor(now / 1000)) return null;
    return data;
  } catch { return null; }
}

function buildAuthorizationUrl(provider, { userId }, env = process.env) {
  const cfg = providerConfig(provider, env);
  if (!cfg.configured) return null;
  const url = new URL(provider.authorizeUrl);
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("redirect_uri", cfg.redirectUri);
  url.searchParams.set("scope", provider.scopes);
  url.searchParams.set("state", signState({ userId, provider: provider.id }, env));
  for (const [k, v] of Object.entries(provider.extraAuthorizeParams)) url.searchParams.set(k, v);
  return url.toString();
}

function encryptionKey(env = process.env) {
  return crypto.createHash("sha256").update(`athlytic-wearable:${stateSecret(env)}`).digest();
}

function encryptToken(value, env = process.env) {
  if (!value) return "";
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(env), iv);
  const encrypted = Buffer.concat([cipher.update(String(value), "utf8"), cipher.final()]);
  return [iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(".");
}

function decryptToken(value, env = process.env) {
  try {
    const [iv, tag, data] = String(value || "").split(".");
    if (!iv || !tag || !data) return "";
    const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(env), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch { return ""; }
}

async function exchangeCode(provider, code, env = process.env, fetchImpl = globalThis.fetch) {
  const cfg = providerConfig(provider, env);
  if (!cfg.configured) throw new Error(`${provider.name} is not configured.`);
  const body = new URLSearchParams({
    grant_type: "authorization_code", code: String(code || ""), redirect_uri: cfg.redirectUri,
  });
  const headers = { "Content-Type": "application/x-www-form-urlencoded" };
  if (provider.id === "fitbit") {
    // Fitbit requires HTTP Basic client authentication on the token endpoint.
    headers.Authorization = `Basic ${Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString("base64")}`;
  } else {
    body.set("client_id", cfg.clientId);
    body.set("client_secret", cfg.clientSecret);
  }
  const res = await fetchImpl(provider.tokenUrl, { method: "POST", headers, body: body.toString() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error(`${provider.name} token exchange failed.`);
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || "",
    expiresAt: data.expires_at ? new Date(data.expires_at * 1000)
      : data.expires_in ? new Date(Date.now() + Number(data.expires_in) * 1000) : null,
    scope: data.scope || provider.scopes,
    providerUserId: String(data.athlete?.id || data.user_id || ""),
    providerName: data.athlete ? [data.athlete.firstname, data.athlete.lastname].filter(Boolean).join(" ") : "",
  };
}

module.exports = {
  PROVIDERS, getProvider, providerConfig, appBaseUrl,
  signState, verifyState, buildAuthorizationUrl,
  encryptToken, decryptToken, exchangeCode,
};
