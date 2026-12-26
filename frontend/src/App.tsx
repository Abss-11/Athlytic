import { Suspense, lazy, useEffect } from "react";
import type { ComponentType, ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import AppShell from "./components/layout/AppShell";
import { useAuth } from "./context/AuthContext";
import type { UserRole } from "./types";

// Lazy chunks can 404 on first navigation after a deploy (stale index.html
// referencing old hashed chunks) or fail on a cold/slow network. Retry the
// import, then reload once to fetch the fresh index instead of erroring.
function lazyWithRetry<P>(load: () => Promise<{ default: ComponentType<P> }>) {
  return lazy(async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const mod = await load();
        window.sessionStorage.removeItem("athlytic-chunk-reload");
        return mod;
      } catch (error) {
        lastError = error;
        await new Promise((resolve) => window.setTimeout(resolve, 400 * (attempt + 1)));
      }
    }
    if (!window.sessionStorage.getItem("athlytic-chunk-reload")) {
      window.sessionStorage.setItem("athlytic-chunk-reload", "1");
      window.location.reload();
      return new Promise<{ default: ComponentType<P> }>(() => {});
    }
    throw lastError;
  });
}

const LandingPage = lazyWithRetry(() => import("./pages/LandingPage"));
const LoginPage = lazyWithRetry(() => import("./pages/LoginPage"));
const RegisterPage = lazyWithRetry(() => import("./pages/RegisterPage"));
const AthleteDashboardPage = lazyWithRetry(() => import("./pages/AthleteDashboardPage"));
const CoachDashboardPage = lazyWithRetry(() => import("./pages/CoachDashboardPage"));
const NutritionPage = lazyWithRetry(() => import("./pages/NutritionPage"));
const WorkoutPage = lazyWithRetry(() => import("./pages/WorkoutPage"));
const RunningPage = lazyWithRetry(() => import("./pages/RunningPage"));
const GoalsPage = lazyWithRetry(() => import("./pages/GoalsPage"));
const ProfilePage = lazyWithRetry(() => import("./pages/ProfilePage"));
const OnboardingPage = lazyWithRetry(() => import("./pages/OnboardingPage"));
const ReportsPage = lazyWithRetry(() => import("./pages/ReportsPage"));
const IntegrationsPage = lazyWithRetry(() => import("./pages/IntegrationsPage"));
const BiomarkersPage = lazyWithRetry(() => import("./pages/BiomarkersPage"));
const CoachConsentPage = lazyWithRetry(() => import("./pages/CoachConsentPage"));
const CoachPilotPage = lazyWithRetry(() => import("./pages/CoachPilotPage"));
const ForgotPasswordPage = lazyWithRetry(() => import("./pages/ForgotPasswordPage"));
const ResetPasswordPage = lazyWithRetry(() => import("./pages/ResetPasswordPage"));
const TrustPage = lazyWithRetry(() => import("./pages/TrustPage"));
const HelpPage = lazyWithRetry(() => import("./pages/HelpPage"));
const ChangelogPage = lazyWithRetry(() => import("./pages/ChangelogPage"));

function DocumentTitle({ title, children }: { title: string; children: ReactNode }) {
  useEffect(() => {
    document.title = title;
  }, [title]);

  return children;
}


function WorkspaceGuard({ role, children }: { role: UserRole; children: ReactNode }) {
  const { user, isAuthenticated, switchingRole } = useAuth();
  if (!isAuthenticated || !user) return <Navigate to="/login" replace />;
  // A dual-role account is entitled to both workspaces: never bounce a
  // switch click back while the active-role flip/token refresh is still
  // settling (that bounce is what made the first click after login look
  // dead). Backend requireRole enforces the same entitlement via the
  // signed roles claim, so this is UX routing, not the security boundary.
  const entitled = user.role === role || Boolean(user.roles?.includes(role));
  if (!entitled && switchingRole === role) {
    return (
      <div role="status" aria-live="polite" className="flex items-center justify-center gap-3 py-24 text-sm font-medium text-app-text-soft">
        <span aria-hidden="true" className="h-5 w-5 animate-spin rounded-full border-2 border-app-primary border-t-transparent" />
        Switching to {role} workspace...
      </div>
    );
  }
  if (!entitled) return <Navigate to={user.role === "coach" ? "/coach" : "/dashboard"} replace />;
  return children;
}

export default function App() {
  const { switchingRole } = useAuth();
  return (
    <Suspense
      fallback={
        <div role="status" aria-live="polite" className="flex min-h-screen items-center justify-center gap-3 bg-app text-sm font-medium text-app-text-soft">
          <span aria-hidden="true" className="h-5 w-5 animate-spin rounded-full border-2 border-app-primary border-t-transparent" />
          {switchingRole ? `Switching to ${switchingRole} workspace...` : "Loading Athlytic..."}
        </div>
      }
    >
      <Routes>
        <Route path="/" element={<DocumentTitle title="Athlytic | Performance OS"><LandingPage /></DocumentTitle>} />
        <Route path="/login" element={<DocumentTitle title="Log in | Athlytic"><LoginPage /></DocumentTitle>} />
        <Route path="/signup" element={<DocumentTitle title="Create account | Athlytic"><RegisterPage /></DocumentTitle>} />
        <Route path="/forgot-password" element={<DocumentTitle title="Forgot password | Athlytic"><ForgotPasswordPage /></DocumentTitle>} />
        <Route path="/reset-password" element={<DocumentTitle title="Reset password | Athlytic"><ResetPasswordPage /></DocumentTitle>} />
        <Route path="/privacy" element={<DocumentTitle title="Privacy | Athlytic"><TrustPage kind="privacy" /></DocumentTitle>} />
        <Route path="/terms" element={<DocumentTitle title="Terms | Athlytic"><TrustPage kind="terms" /></DocumentTitle>} />
        <Route path="/refunds" element={<DocumentTitle title="Refunds | Athlytic"><TrustPage kind="refunds" /></DocumentTitle>} />
        <Route path="/support" element={<DocumentTitle title="Support | Athlytic"><TrustPage kind="support" /></DocumentTitle>} />
        <Route path="/help" element={<DocumentTitle title="Help and FAQ | Athlytic"><HelpPage /></DocumentTitle>} />
        <Route path="/changelog" element={<DocumentTitle title="Changelog | Athlytic"><ChangelogPage /></DocumentTitle>} />
        <Route path="/coach-consent" element={<DocumentTitle title="Coach consent | Athlytic"><CoachConsentPage /></DocumentTitle>} />

        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<WorkspaceGuard role="athlete"><DocumentTitle title="Dashboard | Athlytic"><AthleteDashboardPage /></DocumentTitle></WorkspaceGuard>} />
          <Route path="/onboarding" element={<WorkspaceGuard role="athlete"><DocumentTitle title="Onboarding | Athlytic"><OnboardingPage /></DocumentTitle></WorkspaceGuard>} />
          <Route path="/coach" element={<WorkspaceGuard role="coach"><DocumentTitle title="Coach portal | Athlytic"><CoachDashboardPage /></DocumentTitle></WorkspaceGuard>} />
          <Route path="/coach/pilot" element={<WorkspaceGuard role="coach"><DocumentTitle title="Coach Invite Pilot | Athlytic"><CoachPilotPage /></DocumentTitle></WorkspaceGuard>} />
          <Route path="/nutrition" element={<WorkspaceGuard role="athlete"><DocumentTitle title="Nutrition | Athlytic"><NutritionPage /></DocumentTitle></WorkspaceGuard>} />
          <Route path="/workouts" element={<WorkspaceGuard role="athlete"><DocumentTitle title="Workouts | Athlytic"><WorkoutPage /></DocumentTitle></WorkspaceGuard>} />
          <Route path="/running" element={<WorkspaceGuard role="athlete"><DocumentTitle title="Running | Athlytic"><RunningPage /></DocumentTitle></WorkspaceGuard>} />
          <Route path="/goals" element={<WorkspaceGuard role="athlete"><DocumentTitle title="Goals | Athlytic"><GoalsPage /></DocumentTitle></WorkspaceGuard>} />
          <Route path="/profile" element={<DocumentTitle title="Profile | Athlytic"><ProfilePage /></DocumentTitle>} />
          <Route path="/reports" element={<WorkspaceGuard role="athlete"><DocumentTitle title="Reports | Athlytic"><ReportsPage /></DocumentTitle></WorkspaceGuard>} />
          <Route path="/integrations" element={<WorkspaceGuard role="athlete"><DocumentTitle title="Integrations | Athlytic"><IntegrationsPage /></DocumentTitle></WorkspaceGuard>} />
          <Route path="/biomarkers" element={<WorkspaceGuard role="athlete"><DocumentTitle title="Biomarkers | Athlytic"><BiomarkersPage /></DocumentTitle></WorkspaceGuard>} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
