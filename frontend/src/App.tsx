import { Suspense, lazy, useEffect } from "react";
import type { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import AppShell from "./components/layout/AppShell";
import { useAuth } from "./context/AuthContext";
import type { UserRole } from "./types";

const LandingPage = lazy(() => import("./pages/LandingPage"));
const LoginPage = lazy(() => import("./pages/LoginPage"));
const RegisterPage = lazy(() => import("./pages/RegisterPage"));
const AthleteDashboardPage = lazy(() => import("./pages/AthleteDashboardPage"));
const CoachDashboardPage = lazy(() => import("./pages/CoachDashboardPage"));
const NutritionPage = lazy(() => import("./pages/NutritionPage"));
const WorkoutPage = lazy(() => import("./pages/WorkoutPage"));
const RunningPage = lazy(() => import("./pages/RunningPage"));
const GoalsPage = lazy(() => import("./pages/GoalsPage"));
const ProfilePage = lazy(() => import("./pages/ProfilePage"));
const OnboardingPage = lazy(() => import("./pages/OnboardingPage"));
const ReportsPage = lazy(() => import("./pages/ReportsPage"));
const IntegrationsPage = lazy(() => import("./pages/IntegrationsPage"));
const BiomarkersPage = lazy(() => import("./pages/BiomarkersPage"));
const CoachConsentPage = lazy(() => import("./pages/CoachConsentPage"));
const CoachPilotPage = lazy(() => import("./pages/CoachPilotPage"));
const ForgotPasswordPage = lazy(() => import("./pages/ForgotPasswordPage"));
const ResetPasswordPage = lazy(() => import("./pages/ResetPasswordPage"));
const TrustPage = lazy(() => import("./pages/TrustPage"));
const HelpPage = lazy(() => import("./pages/HelpPage"));
const ChangelogPage = lazy(() => import("./pages/ChangelogPage"));

function DocumentTitle({ title, children }: { title: string; children: ReactNode }) {
  useEffect(() => {
    document.title = title;
  }, [title]);

  return children;
}


function WorkspaceGuard({ role, children }: { role: UserRole; children: ReactNode }) {
  const { user, isAuthenticated } = useAuth();
  if (!isAuthenticated || !user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <Navigate to={user.role === "coach" ? "/coach" : "/dashboard"} replace />;
  return children;
}

export default function App() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-app text-sm font-medium text-app-text-soft">
          Loading Athlytic...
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
