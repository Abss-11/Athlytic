const test = require("node:test");
const assert = require("node:assert/strict");

const { parseDsn, isSentryConfigured, buildEnvelope, captureException } = require("../src/utils/sentry");
const {
  getProvider, providerConfig, buildAuthorizationUrl, signState, verifyState,
  encryptToken, decryptToken, exchangeCode,
} = require("../src/utils/wearables");

const DSN = "https://abc123@o0.ingest.sentry.io/456";

test("Sentry is inert without a DSN and parses a valid DSN", async () => {
  assert.equal(isSentryConfigured({}), false);
  assert.equal(buildEnvelope(new Error("x"), {}, {}), null);
  let called = false;
  assert.equal(await captureException(new Error("x"), {}, {}, async () => { called = true; }), false);
  assert.equal(called, false);
  assert.deepEqual(parseDsn(DSN), {
    publicKey: "abc123",
    envelopeUrl: "https://o0.ingest.sentry.io/api/456/envelope/",
  });
  assert.equal(parseDsn("not a dsn"), null);
});

test("Sentry envelope carries no query string, headers or secrets", async () => {
  let sent;
  const ok = await captureException(new Error("boom"), {
    requestId: "r1", method: "POST", path: "/api/coach/invites?code=SECRET", statusCode: 500,
  }, { SENTRY_DSN: DSN }, async (url, opts) => { sent = { url, opts }; return { ok: true }; });
  assert.equal(ok, true);
  assert.equal(sent.url, "https://o0.ingest.sentry.io/api/456/envelope/");
  assert.ok(!sent.opts.body.includes("SECRET"));
  assert.ok(sent.opts.body.includes("/api/coach/invites"));
  assert.ok(sent.opts.body.includes("boom"));
});

test("wearables are unconfigured until free developer credentials exist", () => {
  for (const id of ["strava", "fitbit"]) {
    const provider = getProvider(id);
    assert.equal(providerConfig(provider, {}).configured, false);
    assert.equal(buildAuthorizationUrl(provider, { userId: "u1" }, {}), null);
  }
  assert.equal(getProvider("garmin"), null);
});

test("authorization URLs carry scopes, redirect and signed state", () => {
  const env = {
    APP_URL: "https://athlytic.example",
    STRAVA_CLIENT_ID: "sid", STRAVA_CLIENT_SECRET: "ssecret",
    FITBIT_CLIENT_ID: "fid", FITBIT_CLIENT_SECRET: "fsecret",
    INTEGRATION_ENCRYPTION_KEY: "test-key",
  };
  const strava = new URL(buildAuthorizationUrl(getProvider("strava"), { userId: "user-1" }, env));
  assert.equal(strava.origin + strava.pathname, "https://www.strava.com/oauth/authorize");
  assert.equal(strava.searchParams.get("redirect_uri"), "https://athlytic.example/api/integrations/strava/callback");
  assert.match(strava.searchParams.get("scope"), /activity:read_all/);
  assert.ok(!strava.toString().includes("ssecret"));
  const fitbit = new URL(buildAuthorizationUrl(getProvider("fitbit"), { userId: "user-1" }, env));
  assert.equal(fitbit.origin + fitbit.pathname, "https://www.fitbit.com/oauth2/authorize");
  assert.match(fitbit.searchParams.get("scope"), /heartrate/);
  assert.ok(!fitbit.toString().includes("fsecret"));
  const state = strava.searchParams.get("state");
  assert.equal(verifyState(state, "strava", env).sub, "user-1");
  assert.equal(verifyState(state, "fitbit", env), null);
  assert.equal(verifyState(`${state}x`, "strava", env), null);
  const expired = signState({ userId: "user-1", provider: "strava" }, env, Date.now() - 11 * 60 * 1000);
  assert.equal(verifyState(expired, "strava", env), null);
});

test("wearable tokens round-trip through AES-GCM and never store plaintext", () => {
  const env = { INTEGRATION_ENCRYPTION_KEY: "test-key" };
  const ciphertext = encryptToken("access-token-value", env);
  assert.ok(!ciphertext.includes("access-token-value"));
  assert.equal(decryptToken(ciphertext, env), "access-token-value");
  assert.equal(decryptToken(ciphertext, { INTEGRATION_ENCRYPTION_KEY: "wrong" }), "");
  assert.equal(encryptToken("", env), "");
});

test("token exchange uses provider-correct client authentication", async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts });
    return { ok: true, json: async () => ({ access_token: "at", refresh_token: "rt", expires_in: 3600, athlete: { id: 7, firstname: "A" } }) };
  };
  const env = {
    APP_URL: "https://athlytic.example",
    STRAVA_CLIENT_ID: "sid", STRAVA_CLIENT_SECRET: "ssecret",
    FITBIT_CLIENT_ID: "fid", FITBIT_CLIENT_SECRET: "fsecret",
  };
  const strava = await exchangeCode(getProvider("strava"), "code1", env, fetchImpl);
  assert.equal(strava.accessToken, "at");
  assert.equal(strava.providerUserId, "7");
  assert.match(calls[0].opts.body, /client_secret=ssecret/);
  await exchangeCode(getProvider("fitbit"), "code2", env, fetchImpl);
  assert.equal(calls[1].opts.headers.Authorization, `Basic ${Buffer.from("fid:fsecret").toString("base64")}`);
  assert.ok(!calls[1].opts.body.includes("fsecret"));
});
