# Athlytic

Athlytic is a modern performance tracking platform for athletes and coaches. It combines training, nutrition, running performance, goals, community, and coach oversight in a responsive React dashboard with a Node/Express API and Mongo-ready schemas.

## Stack

- Frontend: React, TypeScript, Vite, Tailwind CSS, Chart.js
- Backend: Node.js, Express
- Database: MongoDB with Mongoose models
- Auth: JWT
- UX: route-level code splitting, inline validation, toast feedback

## Product Areas

- Athlete dashboard
- Coach portal
- Nutrition tracking
- Workout logging
- Running performance tracking
- Goal tracking
- Community feed
- Profile management
- Landing, login, and signup flows

## Coach Consent And Privacy

Coach access is consent-based. A coach enters an existing athlete email and chooses separate permissions for performance, nutrition, biomarkers, and medical notes. Athlytic creates a seven-day invite link; the athlete opens it, reviews the exact request, and accepts or declines. No athlete appears in the coach roster before acceptance.

Athletes can toggle each permission or revoke a coach from Profile at any time. Biomarker and medical-note access is off by default. Revocation is checked on every coach request, so it takes effect immediately. Biomarker and medical-note views are audit logged with the coach, athlete, action, and timestamp. Existing coach/athlete records are not migrated into access links and therefore do not grant access automatically.

An email address maps to one account. If the same person needs both workspaces, they use the same password to add the second role, then choose Athlete or Coach at login. No duplicate account is created.

### Manual Two-Account Test

1. Create or log in to a coach account and an athlete account with different emails.
2. In Coach Portal, enter the athlete email, choose the requested permissions, and copy the invite link.
3. Open the link as the athlete, reduce any optional permissions, and accept it. The athlete should then appear in the coach roster.
4. Confirm the coach can only see the accepted data. Turn Nutrition, Biomarkers, or Medical notes off in the athlete Profile and confirm those fields disappear immediately.
5. Revoke access from either side and confirm the coach receives `403` for performance reads and writes.

## Project Structure

```text
Athlytic/
  README.md
  frontend/
    src/
      api/
      components/
      context/
      data/
      lib/
      pages/
  backend/
    src/
      config/
      data/
      middleware/
      models/
      routes/
      utils/
```

## Local Setup

### 1. Backend

```bash
cd /Users/abhaychaturvedi/Desktop/Athlytic/backend
cp .env.example .env
npm install
npm run start
```

Notes:

- If `MONGODB_URI` is not set, the API starts with empty in-memory fallback storage. Create accounts through the real signup flow.
- If `MONGODB_URI` is set, auth and tracker reads/writes use MongoDB collections.
- The app keeps the seeded fallback path so the platform still runs locally without a database.

### 2. Frontend

```bash
cd /Users/abhaychaturvedi/Desktop/Athlytic/frontend
cp .env.example .env
npm install
npm run dev
```

Frontend now connects to the backend through Vite proxy by default.

- Browser requests use `/api`
- Vite proxies `/api` to `http://127.0.0.1:5000`
- Override with `VITE_API_URL` if you want a different backend host

You can also run commands from the project root:

```bash
cd /Users/abhaychaturvedi/Desktop/Athlytic
npm run dev:backend
npm run dev:frontend
```

## One Website Mode

If you want Athlytic to run as a single website from one server:

```bash
cd /Users/abhaychaturvedi/Desktop/Athlytic
npm run build:full
npm run start
```

Then open:

```bash
http://127.0.0.1:5000
```

In this mode:

- Express serves the built frontend
- React routes like `/dashboard` work from the same domain
- API routes stay available under `/api/*`

## Deploying On Vercel

Athlytic is now structured so Vercel can:

- build the frontend from `frontend/`
- serve the built SPA from `frontend/dist`
- run the Express backend as Vercel Functions under `/api/*`

### Vercel setup

1. Import the GitHub repository into Vercel
2. Keep the project root as the repository root
3. Vercel will use [vercel.json](/Users/abhaychaturvedi/Desktop/Athlytic/vercel.json)
4. Add these environment variables in Vercel:

```bash
MONGODB_URI=your-mongodb-atlas-uri
JWT_SECRET=your-strong-secret
CORS_ORIGINS=https://your-vercel-domain.vercel.app
VERCEL=1
FRONTEND_URL=https://athlytic-pink.vercel.app
RESEND_API_KEY=your-resend-api-key
RESEND_FROM_EMAIL="Athlytic <invites@your-verified-domain.com>"
```

Coach invite and password-reset email delivery use Resend when `RESEND_API_KEY` and `RESEND_FROM_EMAIL` are set. SMTP can be used instead with `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM`. Invite records are still persisted when mail is unavailable; the API returns `emailDelivery.status` as `sent`, `not_configured`, or `failed` so the UI never reports a false success. Password reset tokens are hashed at rest and expire after 30 minutes.

### Privacy controls

Authenticated users can download a JSON export from `GET /api/profile/me/export` and permanently delete their account and owned records with `DELETE /api/profile/me` and `{ "confirmation": "DELETE" }`. Biomarker reports may be reviewed with a patient name in the browser, but the API strips `patientName` before persistence and responses.

### What gets deployed

- Frontend app routes like `/`, `/dashboard`, `/nutrition`
- Backend API routes like `/api/auth/login`, `/api/nutrition`, `/api/goals`

### Important note for Vercel

For production on Vercel, use MongoDB Atlas rather than a local MongoDB instance, because Vercel Functions cannot connect to databases running only on your laptop. Production now fails fast when `MONGODB_URI` or `JWT_SECRET` is missing instead of silently using temporary in-memory data.

## Important Ports

- Backend API: `http://127.0.0.1:5000`
- Frontend Vite app: usually `http://localhost:5173`

If you open `http://localhost:5001`, that is neither the current backend port nor the default Vite port for this project.

## Main API Routes

- `POST /api/auth/login`
- `POST /api/auth/register`
- `GET /api/dashboard/athlete`
- `GET /api/dashboard/coach`
- `POST /api/coach/invites`
- `GET /api/coach/invites/:code`
- `POST /api/coach/invites/:code/respond`
- `GET /api/coach/links`
- `POST /api/coach/links/:id/resend`
- `GET /api/coach/athlete-links`
- `PATCH /api/coach/athlete-links/:id/permissions`
- `POST /api/coach/athlete-links/:id/revoke`
- `GET /api/coach/athlete-access-audit`
- `GET/POST /api/nutrition`
- `GET/POST /api/workouts`
- `GET/POST /api/running`
- `GET/POST /api/goals`
- `GET/POST /api/community`

## Important Files

- Frontend app entry: `/Users/abhaychaturvedi/Desktop/Athlytic/frontend/src/App.tsx`
- App shell: `/Users/abhaychaturvedi/Desktop/Athlytic/frontend/src/components/layout/AppShell.tsx`
- Theme system: `/Users/abhaychaturvedi/Desktop/Athlytic/frontend/src/context/ThemeContext.tsx`
- Auth state: `/Users/abhaychaturvedi/Desktop/Athlytic/frontend/src/context/AuthContext.tsx`
- Mock dashboard data: `/Users/abhaychaturvedi/Desktop/Athlytic/frontend/src/data/mockData.ts`
- API entry: `/Users/abhaychaturvedi/Desktop/Athlytic/backend/server.js`
- Express app: `/Users/abhaychaturvedi/Desktop/Athlytic/backend/src/app.js`
- Seed data: `/Users/abhaychaturvedi/Desktop/Athlytic/backend/src/data/sampleData.js`
- Auth routes: `/Users/abhaychaturvedi/Desktop/Athlytic/backend/src/routes/authRoutes.js`
- Dashboard routes: `/Users/abhaychaturvedi/Desktop/Athlytic/backend/src/routes/dashboardRoutes.js`
- Mongo models: `/Users/abhaychaturvedi/Desktop/Athlytic/backend/src/models`

## Verification

- Frontend build: `npm run build`
- Backend syntax check: `npm run check`

## Recent Improvements

- Route-level lazy loading to reduce the main frontend bundle
- JWT session persistence in local storage
- Inline validation for auth and tracker forms
- Toast feedback for login, signup, and tracker actions
- Mongo-backed persistence for auth, workouts, nutrition, running, goals, and community when a database is connected

## Next Good Steps

- Add refresh token flow and password hashing policies
- Add role-based route guards on the frontend
- Add test coverage for auth and tracking flows
