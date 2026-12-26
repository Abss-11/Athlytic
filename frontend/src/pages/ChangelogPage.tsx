import { Link } from "react-router-dom";
import Card from "../components/ui/Card";
import SiteFooter from "../components/layout/SiteFooter";

const releases = [
  {
    date: "December 2026",
    title: "Trust and consent foundations",
    items: [
      "Dashboard signals now share one computation and show Not enough data when records are missing.",
      "Coach access uses athlete consent with separate performance, biomarker, and medical-note permissions.",
      "Biomarker imports retain confidence, source snippets, canonical units, and review flags.",
    ],
  },
  {
    date: "Pilot",
    title: "Honest product surfaces",
    items: [
      "Strava and Fitbit OAuth authorization scaffolding is in place (activates with free developer-app credentials); import remains clearly marked not live yet.",
      "Onboarding guides a new athlete to the first workout, meal, or sleep log.",
      "Help, support, legal, and product update pages are available from the footer.",
    ],
  },
];

export default function ChangelogPage() {
  return (
    <div className="min-h-screen bg-app px-4 py-6 md:px-6">
      <main className="mx-auto max-w-4xl">
        <Link to="/" className="text-sm font-semibold text-app-primary hover:underline">Back to Athlytic</Link>
        <Card className="mt-5 p-6 md:p-10">
          <p className="field-label">Changelog</p>
          <h1 className="mt-3 text-4xl font-bold text-app-text md:text-6xl">What is changing in Athlytic.</h1>
          <p className="mt-5 max-w-3xl text-base leading-8 text-app-text-soft">
            We publish the product changes that affect data trust, privacy, and daily use.
          </p>
          <div className="mt-8 grid gap-5">
            {releases.map((release) => (
              <section key={release.title} className="surface-tile">
                <p className="field-label">{release.date}</p>
                <h2 className="mt-2 text-2xl font-semibold text-app-text">{release.title}</h2>
                <ul className="mt-4 grid gap-2 pl-5 text-sm leading-7 text-app-text-soft">
                  {release.items.map((item) => <li key={item} className="list-disc">{item}</li>)}
                </ul>
              </section>
            ))}
          </div>
        </Card>
        <SiteFooter />
      </main>
    </div>
  );
}
