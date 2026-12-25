import { Suspense, lazy, useEffect } from "react";
import type { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import AppShell from "./components/layout/AppShell";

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
          <Route path="/dashboard" element={<DocumentTitle title="Dashboard | Athlytic"><AthleteDashboardPage /></DocumentTitle>} />
          <Route path="/onboarding" element={<DocumentTitle title="Onboarding | Athlytic"><OnboardingPage /></DocumentTitle>} />
          <Route path="/coach" element={<DocumentTitle title="Coach portal | Athlytic"><CoachDashboardPage /></DocumentTitle>} />
          <Route path="/coach/pilot" element={<DocumentTitle title="Coach Invite Pilot | Athlytic"><CoachPilotPage /></DocumentTitle>} />
          <Route path="/nutrition" element={<DocumentTitle title="Nutrition | Athlytic"><NutritionPage /></DocumentTitle>} />
          <Route path="/workouts" element={<DocumentTitle title="Workouts | Athlytic"><WorkoutPage /></DocumentTitle>} />
          <Route path="/running" element={<DocumentTitle title="Running | Athlytic"><RunningPage /></DocumentTitle>} />
          <Route path="/goals" element={<DocumentTitle title="Goals | Athlytic"><GoalsPage /></DocumentTitle>} />
          <Route path="/profile" element={<DocumentTitle title="Profile | Athlytic"><ProfilePage /></DocumentTitle>} />
          <Route path="/reports" element={<DocumentTitle title="Reports | Athlytic"><ReportsPage /></DocumentTitle>} />
          <Route path="/integrations" element={<DocumentTitle title="Integrations | Athlytic"><IntegrationsPage /></DocumentTitle>} />
          <Route path="/biomarkers" element={<DocumentTitle title="Biomarkers | Athlytic"><BiomarkersPage /></DocumentTitle>} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
