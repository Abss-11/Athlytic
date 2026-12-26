// Optional Sentry error reporting (free tier). Inert unless SENTRY_DSN is
// set in the hosting environment: no DSN => no network calls, no behaviour
// change. Implemented as a direct envelope POST so no SDK dependency (and
// no bundle/cold-start cost) is added for an optional integration.
// Privacy: only error type/message/stack, request method + path (no query
// string), request id and environment are sent. Never headers, bodies,
// cookies, tokens, emails or health data.
const crypto = require("crypto");

function parseDsn(dsn) {
  try {
    const url = new URL(String(dsn || "").trim());
    const projectId = url.pathname.replace(/\//g, "");
    if (!url.username || !projectId || !/^https?:$/.test(url.protocol)) return null;
    return {
      publicKey: url.username,
      envelopeUrl: `${url.protocol}//${url.host}/api/${projectId}/envelope/`,
    };
  } catch {
    return null;
  }
}

function isSentryConfigured(env = process.env) {
  return Boolean(parseDsn(env.SENTRY_DSN));
}

function scrubPath(value) {
  return String(value || "").split("?")[0].slice(0, 300);
}

function buildEnvelope(error, context = {}, env = process.env) {
  const parsed = parseDsn(env.SENTRY_DSN);
  if (!parsed) return null;
  const eventId = crypto.randomUUID().replace(/-/g, "");
  const err = error instanceof Error ? error : new Error(String(error || "Unknown error"));
  const event = {
    event_id: eventId,
    timestamp: new Date().toISOString(),
    platform: "node",
    level: "error",
    environment: env.SENTRY_ENVIRONMENT || (env.NODE_ENV === "production" || env.VERCEL === "1" ? "production" : "development"),
    release: env.SENTRY_RELEASE || undefined,
    exception: {
      values: [{
        type: err.name || "Error",
        value: String(err.message || err).slice(0, 1000),
        stacktrace: err.stack ? { frames: [{ filename: "backend", function: String(err.stack).split("\n")[1]?.trim().slice(0, 300) || "unknown" }] } : undefined,
      }],
    },
    tags: { component: "backend" },
    extra: {
      requestId: context.requestId ? String(context.requestId).slice(0, 100) : undefined,
      method: context.method ? String(context.method).slice(0, 10) : undefined,
      path: context.path ? scrubPath(context.path) : undefined,
      statusCode: Number(context.statusCode) || undefined,
    },
  };
  const header = { event_id: eventId, sent_at: new Date().toISOString(), dsn: env.SENTRY_DSN };
  const body = [JSON.stringify(header), JSON.stringify({ type: "event" }), JSON.stringify(event)].join("\n");
  return { url: parsed.envelopeUrl, publicKey: parsed.publicKey, body, eventId };
}

// Fire-and-forget; reporting must never break or delay the response path.
function captureException(error, context = {}, env = process.env, fetchImpl = globalThis.fetch) {
  const envelope = buildEnvelope(error, context, env);
  if (!envelope || typeof fetchImpl !== "function") return Promise.resolve(false);
  return Promise.resolve()
    .then(() => fetchImpl(envelope.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-sentry-envelope",
        "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${envelope.publicKey}, sentry_client=athlytic-backend/1.0`,
      },
      body: envelope.body,
      signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(3000) : undefined,
    }))
    .then((res) => Boolean(res && res.ok))
    .catch(() => false);
}

module.exports = { parseDsn, isSentryConfigured, buildEnvelope, captureException, scrubPath };
