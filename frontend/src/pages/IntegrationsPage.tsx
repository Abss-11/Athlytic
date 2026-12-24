import PageHeader from "../components/layout/PageHeader";
import Card from "../components/ui/Card";
import PageSummaryCard from "../components/ui/PageSummaryCard";

type Provider = {
  id: string;
  name: string;
  description: string;
  metrics: string[];
  colorFrom: string;
  colorTo: string;
};

const providers: Provider[] = [
  {
    id: "apple_health",
    name: "Apple Health",
    description: "Apple Health is not available as a browser or web connection in this release. Use manual logs until a supported authorization flow is ready.",
    metrics: ["Web connection unavailable", "Manual logs supported"],
    colorFrom: "from-rose-500",
    colorTo: "to-orange-500",
  },
  {
    id: "garmin",
    name: "Garmin Connect",
    description: "Garmin authorization and data mapping are not live yet. Nothing is connected or imported from this page.",
    metrics: ["OAuth coming soon", "No import yet"],
    colorFrom: "from-blue-500",
    colorTo: "to-cyan-400",
  },
  {
    id: "whoop",
    name: "WHOOP",
    description: "WHOOP authorization and data mapping are not live yet. Nothing is connected or imported from this page.",
    metrics: ["OAuth coming soon", "No import yet"],
    colorFrom: "from-slate-800",
    colorTo: "to-slate-900 border border-slate-700",
  },
  {
    id: "oura",
    name: "Oura Ring",
    description: "Oura authorization and data mapping are not live yet. Nothing is connected or imported from this page.",
    metrics: ["OAuth coming soon", "No import yet"],
    colorFrom: "from-emerald-500",
    colorTo: "to-teal-500",
  },
];

export default function IntegrationsPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Integrations & Devices"
        title="Wearable connections are coming soon."
        description="No wearable OAuth connection is enabled in this release. We will only show a Connect action after authorization, data mapping, and import are working end to end."
        badge="Coming soon"
      />

      <PageSummaryCard
        eyebrow="Integrations overview"
        title="Bring the whole signal together."
        description="Every provider is currently read-only and clearly marked as coming soon; manual workout, running, sleep, and nutrition logs remain the source of truth."
        value="0"
        valueLabel="live integrations"
        metrics={[
          { label: "OAuth", value: "Coming soon", detail: "No provider authorization yet" },
          { label: "Imports", value: "0 live", detail: "No provider data is imported" },
          { label: "Apple Health", value: "Web unavailable", detail: "Manual logs only" },
          { label: "Next action", value: "Manual log", detail: "Use Workouts, Running, or Sleep" },
        ]}
      />

      <section className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-2">
        {providers.map((provider) => (
          <Card key={provider.id} className="editorial-card editorial-card--surface flex min-h-[360px] flex-col">
            <div className={`h-24 w-full rounded-2xl bg-gradient-to-br ${provider.colorFrom} ${provider.colorTo} flex items-center justify-center p-6 shadow-inner`}>
              <h3 className="text-2xl font-bold tracking-tight text-white drop-shadow-sm">{provider.name}</h3>
            </div>
            
            <div className="mt-6 flex flex-1 flex-col justify-between">
              <div>
                <p className="text-sm font-medium leading-relaxed text-app-text-soft">
                  {provider.description}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {provider.metrics.map((metric) => (
                    <span
                      key={metric}
                      className="rounded-full bg-app-surface-strong px-3 py-1 text-xs font-semibold text-app-text-soft"
                    >
                      {metric}
                    </span>
                  ))}
                </div>
              </div>
              
              <div className="mt-8">
                <span className="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-app-surface-strong px-5 py-3 text-sm font-semibold text-app-text-soft">
                  Connect: coming soon
                </span>
              </div>
            </div>
          </Card>
        ))}
      </section>
    </div>
  );
}
