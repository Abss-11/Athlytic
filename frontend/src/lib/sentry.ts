// Optional Sentry error reporting (free tier). Inert unless VITE_SENTRY_DSN
// is set at build time: no DSN => no listeners, no network calls. Direct
// envelope POST (no SDK dependency / bundle cost). Privacy: error
// type/message, route path without query string, and environment only —
// never tokens, emails, form data or health data.

type SentryTarget = { envelopeUrl: string; publicKey: string; dsn: string };

function parseDsn(dsn: string): SentryTarget | null {
  try {
    const url = new URL(dsn.trim());
    const projectId = url.pathname.replace(/\//g, "");
    if (!url.username || !projectId) return null;
    return {
      publicKey: url.username,
      envelopeUrl: `${url.protocol}//${url.host}/api/${projectId}/envelope/`,
      dsn,
    };
  } catch {
    return null;
  }
}

const target = parseDsn(import.meta.env.VITE_SENTRY_DSN || "");

export function isSentryConfigured(): boolean {
  return Boolean(target);
}

export function captureException(error: unknown): void {
  if (!target) return;
  try {
    const err = error instanceof Error ? error : new Error(String(error || "Unknown error"));
    const eventId = crypto.randomUUID().replace(/-/g, "");
    const event = {
      event_id: eventId,
      timestamp: new Date().toISOString(),
      platform: "javascript",
      level: "error",
      environment: import.meta.env.MODE || "production",
      exception: { values: [{ type: err.name || "Error", value: String(err.message || err).slice(0, 1000) }] },
      tags: { component: "frontend" },
      extra: { path: window.location.pathname.slice(0, 300) },
    };
    const body = [
      JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString(), dsn: target.dsn }),
      JSON.stringify({ type: "event" }),
      JSON.stringify(event),
    ].join("\n");
    void fetch(target.envelopeUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-sentry-envelope",
        "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${target.publicKey}, sentry_client=athlytic-frontend/1.0`,
      },
      body,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Reporting must never break the app.
  }
}

let installed = false;
export function initSentry(): void {
  if (!target || installed) return;
  installed = true;
  window.addEventListener("error", (event) => captureException(event.error || event.message));
  window.addEventListener("unhandledrejection", (event) => captureException(event.reason));
}
