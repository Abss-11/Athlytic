import { Navigate } from "react-router-dom";
import CoachInvitePanel from "../components/coach/CoachInvitePanel";
import PageHeader from "../components/layout/PageHeader";
import Card from "../components/ui/Card";
import PageSummaryCard from "../components/ui/PageSummaryCard";
import { useAuth } from "../context/AuthContext";

export default function CoachPilotPage() {
  const { user } = useAuth();

  if (user?.role !== "coach") {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="app-page">
      <PageHeader
        eyebrow="Coach invite pilot"
        title="Build a consented squad before sharing performance data."
        description="Invite athletes, let them choose exactly what you can see, and manage the active squad from one pilot workspace. No athlete data appears before acceptance."
        badge="Consent required"
      />

      <PageSummaryCard
        eyebrow="Pilot flow"
        title="Invite, accept, coach."
        description="The pilot keeps performance, nutrition, biomarkers, and medical notes as separate permissions. Athletes can revoke access at any time."
        value="3"
        valueLabel="steps"
        tone="blue"
        metrics={[
          { label: "1. Invite", value: "Create", detail: "Send a time-limited link" },
          { label: "2. Consent", value: "Athlete decides", detail: "Accept, decline, or adjust" },
          { label: "3. Squad", value: "Active only", detail: "Only accepted links appear" },
          { label: "Privacy", value: "Revocable", detail: "Access ends immediately" },
        ]}
      />

      <section className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <CoachInvitePanel />
        <Card className="editorial-card editorial-card--surface">
          <p className="field-label">Pilot rules</p>
          <h2 className="mt-2 text-2xl font-semibold text-app-text">A clear squad boundary</h2>
          <div className="mt-5 grid gap-3">
            {[
              "Pending invites are not athlete data.",
              "Active roster entries require athlete acceptance.",
              "Biomarkers and medical notes need separate consent.",
              "Revoking either side removes access immediately.",
            ].map((rule) => (
              <div key={rule} className="surface-tile text-sm leading-6 text-app-text-soft">
                {rule}
              </div>
            ))}
          </div>
        </Card>
      </section>
    </div>
  );
}
