import { useEffect, useState } from "react";
import PageHeader from "../components/layout/PageHeader";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import PageSummaryCard from "../components/ui/PageSummaryCard";
import { integrationApi } from "../api/api";
import { useToast } from "../context/ToastContext";

type OAuthProvider = {
  id: string;
  name: string;
  metrics: string[];
  configured: boolean;
  connected: boolean;
  providerName?: string;
  importLive: boolean;
};

const oauthMeta: Record<string, { description: string; colorFrom: string; colorTo: string }> = {
  strava: {
    description: "Connect Strava to authorize Athlytic for your activities and runs. Authorization is ready; activity import mapping is the next step, so nothing is imported yet.",
    colorFrom: "from-orange-500",
    colorTo: "to-red-500",
  },
  fitbit: {
    description: "Connect Fitbit to authorize Athlytic for activity, heart rate and sleep. Authorization is ready; data import mapping is the next step, so nothing is imported yet.",
    colorFrom: "from-teal-500",
    colorTo: "to-emerald-600",
  },
};

const comingSoon = [
  { id: "apple_health", name: "Apple Health", description: "Apple Health is not available as a browser or web connection. Use manual logs until a supported authorization flow is ready.", metrics: ["Web connection unavailable", "Manual logs supported"], colorFrom: "from-rose-500", colorTo: "to-orange-500" },
  { id: "garmin", name: "Garmin Connect", description: "Garmin authorization and data mapping are not live yet. Nothing is connected or imported from this page.", metrics: ["OAuth coming soon", "No import yet"], colorFrom: "from-blue-500", colorTo: "to-cyan-400" },
  { id: "whoop", name: "WHOOP", description: "WHOOP authorization and data mapping are not live yet. Nothing is connected or imported from this page.", metrics: ["OAuth coming soon", "No import yet"], colorFrom: "from-slate-800", colorTo: "to-slate-900 border border-slate-700" },
  { id: "oura", name: "Oura Ring", description: "Oura authorization and data mapping are not live yet. Nothing is connected or imported from this page.", metrics: ["OAuth coming soon", "No import yet"], colorFrom: "from-emerald-500", colorTo: "to-teal-500" },
];

export default function IntegrationsPage() {
  const { pushToast } = useToast();
  const [providers, setProviders] = useState<OAuthProvider[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("connected")) pushToast("Wearable connected. Authorization saved; data import is not live yet.", "success");
    if (params.get("error")) pushToast("Connection not completed. Authorization was denied or expired; try again.", "error");
    integrationApi.status()
      .then((res) => setProviders(res.data.providers || []))
      .catch(() => setProviders([]))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function connect(provider: OAuthProvider) {
    setBusy(provider.id);
    try {
      const res = await integrationApi.connect(provider.id);
      if (res.data.authorizationUrl) window.location.assign(res.data.authorizationUrl);
    } catch (error) {
      const message = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
      pushToast(message || `${provider.name} connection is not set up yet.`, "error");
      setBusy("");
    }
  }

  async function disconnect(provider: OAuthProvider) {
    setBusy(provider.id);
    try {
      await integrationApi.disconnect(provider.id);
      setProviders((rows) => rows.map((r) => (r.id === provider.id ? { ...r, connected: false, providerName: "" } : r)));
      pushToast(`${provider.name} disconnected. Stored authorization was removed.`, "success");
    } catch {
      pushToast("Could not disconnect. Try again in a moment.", "error");
    } finally {
      setBusy("");
    }
  }

  const connectedCount = providers.filter((p) => p.connected).length;

  return (
    <div>
      <PageHeader
        eyebrow="Integrations & Devices"
        title="Connect Strava or Fitbit."
        description="OAuth authorization for Strava and Fitbit is built in. It activates once the free developer-app credentials are added in hosting settings; data import mapping follows, and manual logs remain the source of truth until then."
        badge={connectedCount ? `${connectedCount} connected` : "OAuth ready"}
      />

      <PageSummaryCard
        eyebrow="Integrations overview"
        title="Bring the whole signal together."
        description="Strava and Fitbit authorization is ready. Nothing is imported yet — Athlytic will only claim an import after data mapping is verified end to end."
        value={String(connectedCount)}
        valueLabel="connected wearables"
        metrics={[
          { label: "Strava / Fitbit", value: "OAuth ready", detail: "Free developer apps" },
          { label: "Imports", value: "Not live yet", detail: "No provider data is imported" },
          { label: "Apple Health", value: "Web unavailable", detail: "Manual logs only" },
          { label: "Next action", value: connectedCount ? "Manual log" : "Connect", detail: connectedCount ? "Use Workouts, Running, or Sleep" : "Authorize a provider below" },
        ]}
      />

      <section className="mt-8 grid gap-6 sm:grid-cols-2">
        {(loading ? [] : providers).map((provider) => {
          const meta = oauthMeta[provider.id];
          return (
            <Card key={provider.id} className="editorial-card editorial-card--surface flex min-h-[360px] flex-col">
              <div className={`flex h-24 w-full items-center justify-center rounded-2xl bg-gradient-to-br ${meta?.colorFrom} ${meta?.colorTo} p-6 shadow-inner`}>
                <h3 className="text-2xl font-bold tracking-tight text-white drop-shadow-sm">{provider.name}</h3>
              </div>
              <div className="mt-6 flex flex-1 flex-col justify-between">
                <div>
                  <p className="text-sm font-medium leading-relaxed text-app-text-soft">{meta?.description}</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {provider.metrics.map((metric) => (
                      <span key={metric} className="rounded-full bg-app-surface-strong px-3 py-1 text-xs font-semibold text-app-text-soft">{metric}</span>
                    ))}
                    <span className="rounded-full bg-app-surface-strong px-3 py-1 text-xs font-semibold text-app-text-soft">
                      {provider.connected ? `Connected${provider.providerName ? ` as ${provider.providerName}` : ""}` : provider.configured ? "Ready to connect" : "Setup pending"}
                    </span>
                  </div>
                </div>
                <div className="mt-8">
                  {provider.connected ? (
                    <Button variant="secondary" className="w-full" disabled={busy === provider.id} onClick={() => disconnect(provider)}>
                      {busy === provider.id ? "Disconnecting..." : `Disconnect ${provider.name}`}
                    </Button>
                  ) : (
                    <Button className="w-full" disabled={busy === provider.id} onClick={() => connect(provider)}>
                      {busy === provider.id ? "Opening authorization..." : provider.configured ? `Connect ${provider.name}` : `${provider.name}: setup pending`}
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
        {comingSoon.map((provider) => (
          <Card key={provider.id} className="editorial-card editorial-card--surface flex min-h-[360px] flex-col">
            <div className={`flex h-24 w-full items-center justify-center rounded-2xl bg-gradient-to-br ${provider.colorFrom} ${provider.colorTo} p-6 shadow-inner`}>
              <h3 className="text-2xl font-bold tracking-tight text-white drop-shadow-sm">{provider.name}</h3>
            </div>
            <div className="mt-6 flex flex-1 flex-col justify-between">
              <div>
                <p className="text-sm font-medium leading-relaxed text-app-text-soft">{provider.description}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {provider.metrics.map((metric) => (
                    <span key={metric} className="rounded-full bg-app-surface-strong px-3 py-1 text-xs font-semibold text-app-text-soft">{metric}</span>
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
