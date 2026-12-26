# Athlytic Roadmap

Last updated: 26 December 2026

Athlytic's core product is live. This roadmap separates what is done, what
comes next, and what is deliberately parked for later so the product never
shows a feature that does not actually work yet.

## Done — live core (December 2026)

- One account, switchable athlete and coach workspaces, same email/password.
- Consent-first coach invites: coach invites any email, existing athlete
  accepts, new athlete registers through the invite link then accepts.
  Sensitive scopes (nutrition, biomarkers, medical notes) are off by default,
  athlete can reduce scopes, revoke stops access immediately, sensitive
  views are audit-logged.
- Athlete tracking: dashboard/readiness, workouts, nutrition, running,
  goals, reports, biomarkers with lab-report OCR import (confidence badges,
  duplicate protection, edit/delete), profile, community.
- Coach portal: roster, compliance, attention queue, assign goals,
  feedback/notes, consent scopes enforced server-side.
- One-click athlete and coach demos with rich, internally consistent sample
  data; demo is read-only and clearly labelled.
- Free invite sharing without a domain: share sheet, copy message, email
  from the coach's own app (mailto), WhatsApp.
- Speed: functions run in Mumbai beside the database, parallel scoped
  queries, client read cache, lazy charts, optimistic goal assignment,
  skeleton loading instead of false-empty flashes.
- Reliability: MongoDB URI normalisation, partial unique biomarker index,
  free mongodump backup + scratch restore-test scripts
  (see `docs/OPERATIONS.md`), backend test suite, lint, production build.

## Next — pilot readiness (January 2027)

Goal: real athletes and one real coach using it weekly, with feedback.

1. **Pilot with real users.** Share with a college faculty member and the
   sports-science reviewer; onboard 3–5 athletes and 1 coach. Watch where
   they get stuck before building anything new.
2. **Feedback loop.** Simple in-app feedback link/form; weekly review of
   pilot issues; fix trust bugs before features.
3. **Weekly backup routine.** Run the free backup weekly, keep an encrypted
   copy off the laptop, restore-test into a scratch database monthly.
4. **Atlas hygiene.** Keep `0.0.0.0/0` while on Vercel serverless (dynamic
   egress IPs; removing it breaks production login). Mitigate with a strong
   unique database password and a least-privilege database user
   (`readWrite` on the Athlytic database only). Delete stale temporary
   `/32` entries. Rotate the password after any screenshot exposure,
   updating Vercel in the same sitting.
5. **Invite-repair dry run.** Run the invite repair script in dry-run mode
   after a backup; apply only if it reports real damage.
6. **Cleanup.** Remove leftover verification goals/data from the real
   account once the pilot starts.

## Later — future prospects (parked on purpose)

These were prototyped on 26 December 2026 and deliberately removed from the
live product because they cannot work end-to-end until external accounts and
credentials exist. Do not re-add the UI until the full flow is verified.

### Wearable integrations (Strava first, then Fitbit)

- Why: automatic activity, heart-rate and sleep sync instead of manual logs.
- Cost: provider developer APIs are free.
- What it needs: a Strava API app (strava.com/settings/api) and/or a Fitbit
  Server app (dev.fitbit.com), client ID/secret stored only in Vercel env
  vars, OAuth callback URLs
  (`<APP_URL>/api/integrations/strava/callback`,
  `<APP_URL>/api/integrations/fitbit/callback`).
- Build order when revived: OAuth connect with HMAC-signed state, tokens
  stored only as AES-256-GCM ciphertext and never returned to the browser,
  then verified data-import mapping (activities → runs/workouts,
  sleep/HR → recovery), disconnect, and honest sync status. Ship only when
  import actually works — no "setup pending" buttons.
- Apple Health, Garmin, WHOOP and Oura stay "coming soon" until their
  access routes are confirmed; Apple Health needs a native app or a
  HealthKit bridge, so it is the longest path.

### Sentry error tracking

- Why: crash alerts with stack traces instead of finding bugs from users.
- Cost: free tier is enough for the pilot.
- What it needs: a free Sentry project; `SENTRY_DSN` (backend) and
  `VITE_SENTRY_DSN` (frontend) in Vercel env vars.
- Rules when revived: privacy-scrubbed events only (error type/message,
  route path without query string, request id, environment). Never headers,
  bodies, cookies, tokens, emails or health data. Inert when no DSN is set.

### Custom domain + automatic invite email

- Why: invite links arrive in the athlete's inbox automatically instead of
  copy/share by hand.
- Cost: roughly ₹680/year for a `.in` domain if available; Resend free tier
  covers pilot volume. Deferred until there is money/pilot demand — the
  free copy-link/share/mailto/WhatsApp routes cover the pilot.
- Build order: buy domain, verify sender in Resend, send invite email on
  creation, keep copy-link as fallback, never claim an email was sent when
  it was not.

### Product depth (after pilot feedback)

- Coach biomarker panel rendering in the coach UI (data already scope-gated).
- Pagination/bounded queries for roster and community at larger scale.
- JWT revocation/session management.
- Scroll restoration and remaining mobile/slow-network polish.
- SEO, PWA install prompt, naming/branding pass.
- HRV/Body Battery only with real wearable data — never synthetic.

## Explicitly not now

- Moving hosting (stay on Vercel + MongoDB Atlas free tier until pilot
  demand proves otherwise; later option: Vercel frontend, Render/Railway
  backend, paid Atlas backups).
- Paid plans/billing before pilot retention is proven.
- Any feature that displays data the user did not provide or a connected
  device did not measure.
