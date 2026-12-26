import { Link } from "react-router-dom";
import Card from "../components/ui/Card";
import SiteFooter from "../components/layout/SiteFooter";

const faqs = [
  {
    question: "What should I log first?",
    answer: "After onboarding, choose one quick signal: a workout, meal, or sleep entry. The dashboard will replace empty states as soon as your records are saved.",
  },
  {
    question: "Why does readiness say Not enough data?",
    answer: "Athlytic does not invent readiness from missing records. Log sleep and training first, then the shared signal can calculate a grounded status.",
  },
  {
    question: "How does coach sharing work?",
    answer: "A coach sends an invite link. You review the requested permissions and accept, decline, or change visibility. Biomarkers and medical notes are separate controls.",
  },
  {
    question: "Are wearable integrations live?",
    answer: "Strava and Fitbit OAuth authorization is built in and activates once the free developer-app credentials are configured. Data import is not live yet, so manual logs remain the source of truth; the Integrations page labels each provider honestly.",
  },
  {
    question: "Is Athlytic medical advice?",
    answer: "No. Athlytic provides performance context and does not diagnose conditions. Discuss concerning health information with a qualified clinician.",
  },
];

export default function HelpPage() {
  return (
    <div className="min-h-screen bg-app px-4 py-6 md:px-6">
      <main className="mx-auto max-w-4xl">
        <Link to="/" className="text-sm font-semibold text-app-primary hover:underline">Back to Athlytic</Link>
        <Card className="mt-5 p-6 md:p-10">
          <p className="field-label">Help and FAQ</p>
          <h1 className="mt-3 text-4xl font-bold text-app-text md:text-6xl">Answers for your next session.</h1>
          <p className="mt-5 max-w-3xl text-base leading-8 text-app-text-soft">
            Athlytic is designed for short daily logs and clear performance context. If your question is not here, email support@athlytic.app.
          </p>
          <div className="mt-8 grid gap-4">
            {faqs.map((faq) => (
              <section key={faq.question} className="surface-tile">
                <h2 className="text-lg font-semibold text-app-text">{faq.question}</h2>
                <p className="mt-2 text-sm leading-7 text-app-text-soft">{faq.answer}</p>
              </section>
            ))}
          </div>
        </Card>
        <SiteFooter />
      </main>
    </div>
  );
}
