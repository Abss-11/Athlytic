import { Link } from "react-router-dom";
import Card from "../components/ui/Card";
import SiteFooter from "../components/layout/SiteFooter";

type TrustPageKind = "privacy" | "terms" | "refunds" | "support";

const pageContent: Record<TrustPageKind, { eyebrow: string; title: string; intro: string; sections: { heading: string; body: string }[] }> = {
  privacy: {
    eyebrow: "Privacy",
    title: "Your performance data stays yours.",
    intro: "This page explains the data Athlytic collects, why it is used, and the controls available to you.",
    sections: [
      { heading: "What we store", body: "Account details, profile inputs, workouts, running, nutrition, sleep, goals, and biomarkers are stored to provide the features you request." },
      { heading: "How we use it", body: "Athlytic uses your records to calculate performance context, show trends, and support consent-based coach access. We do not use a single result to diagnose a condition." },
      { heading: "Your controls", body: "You can edit or delete your logs, revoke coach access, and contact support about account or data requests." },
    ],
  },
  terms: {
    eyebrow: "Terms",
    title: "Use Athlytic as performance context.",
    intro: "By using Athlytic, you agree to use the service lawfully and understand its limits.",
    sections: [
      { heading: "Not medical advice", body: "Athlytic is not a medical device, clinician, emergency service, or substitute for professional care. Discuss concerning results with a qualified clinician." },
      { heading: "Your responsibility", body: "You are responsible for the accuracy of information you enter and for deciding whether training or nutrition changes are appropriate for you." },
      { heading: "Coach sharing", body: "Coach access is consent-based. You choose the requested permissions and can change or revoke them from your profile." },
    ],
  },
  refunds: {
    eyebrow: "Refund and cancellation",
    title: "Clear billing terms before you pay.",
    intro: "Athlytic billing is not currently connected to a live payment processor. Paid plans shown in the product are not a charge or a promise of automatic renewal.",
    sections: [
      { heading: "Current status", body: "Pro, yearly, and student pricing are preview information while payments are being implemented. No card, payment method, trial, renewal, or GST charge is collected through this app." },
      { heading: "Cancellation", body: "Because live billing is not enabled, there is no active subscription to cancel and no renewal is processed. The final cancellation terms will be shown before checkout." },
      { heading: "Refunds", body: "If a payment is ever taken in error after billing launches, contact support with the account email and payment reference. The final refund policy will be shown before checkout." },
    ],
  },
  support: {
    eyebrow: "Contact and support",
    title: "Get help from the Athlytic team.",
    intro: "Support is currently handled by email. Include the account email, page, and a short description of the issue. Do not email passwords or database connection strings.",
    sections: [
      { heading: "Account help", body: "For access, profile, or data questions, email support@athlytic.app from the address associated with your account." },
      { heading: "Password recovery", body: "Use the Forgot password flow to request a time-limited reset link. If email delivery is unavailable, contact support; Athlytic will never ask you to send your password." },
      { heading: "Health information", body: "For urgent symptoms or medical decisions, contact a qualified clinician or local emergency service rather than relying on Athlytic." },
    ],
  },
};

export default function TrustPage({ kind }: { kind: TrustPageKind }) {
  const content = pageContent[kind];

  return (
    <div className="min-h-screen bg-app px-4 py-6 md:px-6">
      <main className="mx-auto max-w-4xl">
        <Link to="/" className="text-sm font-semibold text-app-primary hover:underline">
          Back to Athlytic
        </Link>
        <Card className="mt-5 p-6 md:p-10">
          <p className="field-label">{content.eyebrow}</p>
          <h1 className="mt-3 text-4xl font-bold text-app-text md:text-6xl">{content.title}</h1>
          <p className="mt-5 max-w-3xl text-base leading-8 text-app-text-soft">{content.intro}</p>
          <div className="mt-8 grid gap-5">
            {content.sections.map((section) => (
              <section key={section.heading} className="surface-tile">
                <h2 className="text-xl font-semibold text-app-text">{section.heading}</h2>
                <p className="mt-3 text-sm leading-7 text-app-text-soft">{section.body}</p>
              </section>
            ))}
          </div>
        </Card>
        <SiteFooter />
      </main>
    </div>
  );
}
