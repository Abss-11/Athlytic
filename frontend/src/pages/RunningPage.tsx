import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import axios from "axios";
import { runningApi } from "../api/api";
import PageHeader from "../components/layout/PageHeader";
import Card from "../components/ui/Card";
import Input from "../components/ui/Input";
import Button from "../components/ui/Button";
import PageSummaryCard from "../components/ui/PageSummaryCard";
import SectionSkeleton from "../components/ui/Skeleton";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";
import { extractApiErrorMessage, isPositiveNumber } from "../lib/validation";
// Recharts is ~370KB; the run list/summary must paint before it downloads.
const RechartsDistanceCard = lazy(() =>
  import("../components/charts/RechartsRunningCharts").then((m) => ({ default: m.RechartsDistanceCard }))
);
const RechartsPaceCard = lazy(() =>
  import("../components/charts/RechartsRunningCharts").then((m) => ({ default: m.RechartsPaceCard }))
);
const RechartsSpeedCard = lazy(() =>
  import("../components/charts/RechartsRunningCharts").then((m) => ({ default: m.RechartsSpeedCard }))
);
const runningChartFallback = (
  <div role="status" aria-label="Loading chart" className="min-h-[280px] animate-pulse rounded-3xl border border-app-border/60 bg-app-surface-soft/70" />
);

type RunningLog = {
  id: string;
  distanceKm: number;
  durationMinutes: number;
  pace: string;
  vo2Max: number;
  personalRecord: boolean;
  createdAt?: string;
  loggedAt?: string;
};

type RunningApiLog = Partial<RunningLog> & {
  id: string;
};

type RunningForm = {
  distanceKm: string;
  durationMinutes: string;
  pace: string;
  vo2Max: string;
};

const initialForm: RunningForm = {
  distanceKm: "",
  durationMinutes: "",
  pace: "",
  vo2Max: "",
};

function parseOptionalNumber(value: string) {
  if (value.trim() === "") {
    return undefined;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function toForm(item: RunningLog): RunningForm {
  return {
    distanceKm: String(item.distanceKm),
    durationMinutes: String(item.durationMinutes ?? 0),
    pace: item.pace,
    vo2Max: String(item.vo2Max ?? 0),
  };
}

function calculateSpeed(distanceKm: number, durationMinutes: number): number {
  if (!durationMinutes || durationMinutes <= 0) return 0;
  const speed = distanceKm / (durationMinutes / 60);
  return Number.isFinite(speed) ? parseFloat(speed.toFixed(2)) : 0;
}

function parsePaceToDecimal(paceStr: string): number {
  if (!paceStr) return 0;
  const match = paceStr.match(/(\d+):(\d+)/);
  if (match) {
    const mins = parseInt(match[1], 10);
    const secs = parseInt(match[2], 10);
    return mins + secs / 60;
  }
  const num = parseFloat(paceStr);
  return Number.isFinite(num) ? num : 0;
}

export default function RunningPage() {
  const { pushToast } = useToast();
  const { user } = useAuth();
  const isDemo = Boolean(user?.isDemo);
  const [form, setForm] = useState<RunningForm>(initialForm);

  const autoCalculatePace = (distanceVal: string, durationVal: string) => {
    const d = parseFloat(distanceVal);
    const t = parseFloat(durationVal);
    if (!d || d <= 0 || !t || t <= 0) return "";
    
    const paceDecimal = t / d;
    const mins = Math.floor(paceDecimal);
    let secs = Math.round((paceDecimal - mins) * 60); const carry = Math.floor(secs / 60); secs -= carry * 60; const totalMins = mins + carry;
    return `${totalMins}:${secs < 10 ? "0" : ""}${secs}`;
  };
  const [sessions, setSessions] = useState<RunningLog[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletedSession, setDeletedSession] = useState<RunningLog | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoadingRuns, setIsLoadingRuns] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [isUndoing, setIsUndoing] = useState(false);

  const loadRuns = useCallback(async () => {
    const response = await runningApi.list();
    const rows = Array.isArray(response.data) ? response.data : [];
    setSessions(
      rows.map((entry: RunningApiLog) => ({
        id: entry.id,
        distanceKm: entry.distanceKm ?? 0,
        durationMinutes: entry.durationMinutes ?? 0,
        pace: entry.pace ?? "",
        vo2Max: entry.vo2Max ?? 0,
        personalRecord: Boolean(entry.personalRecord),
        createdAt: entry.createdAt,
        loggedAt: entry.loggedAt,
      }))
    );
  }, []);

  const loadWithRetry = useCallback(async () => {
    setIsLoadingRuns(true);
    setLoadError("");
    // First load can hit a cold backend; retry once before showing an error
    // instead of silently rendering a false "no runs" empty state.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await loadRuns();
        setIsLoadingRuns(false);
        return;
      } catch (error) {
        if (attempt === 0) {
          await new Promise((resolve) => window.setTimeout(resolve, 600));
          continue;
        }
        if (!axios.isAxiosError(error)) console.error(error);
        setLoadError(extractApiErrorMessage(error, "Could not load your runs. Check your connection and retry."));
        setIsLoadingRuns(false);
      }
    }
  }, [loadRuns]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      for (let attempt = 0; attempt < 2 && !cancelled; attempt += 1) {
        try {
          await loadRuns();
          if (!cancelled) setIsLoadingRuns(false);
          return;
        } catch (error) {
          if (attempt === 0) {
            await new Promise((resolve) => window.setTimeout(resolve, 600));
            continue;
          }
          if (!cancelled) {
            if (!axios.isAxiosError(error)) console.error(error);
            setLoadError(extractApiErrorMessage(error, "Could not load your runs. Check your connection and retry."));
            setIsLoadingRuns(false);
          }
        }
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [loadRuns]);

  async function handleSubmit() {
    if (!isPositiveNumber(form.distanceKm) || !form.pace.trim()) {
      pushToast("Enter a valid distance and pace before saving the run.", "error");
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        distanceKm: Number(form.distanceKm),
        durationMinutes: parseOptionalNumber(form.durationMinutes),
        pace: form.pace.trim(),
        vo2Max: parseOptionalNumber(form.vo2Max),
        personalRecord: editingId ? Boolean(sessions.find((s) => s.id === editingId)?.personalRecord) : false,
      };

      if (editingId) {
        await runningApi.update(editingId, payload);
        pushToast("Running session updated.", "success");
      } else {
        await runningApi.create(payload);
        pushToast("Running session saved.", "success");
      }

      await loadRuns();
      setEditingId(null);
      setForm(initialForm);
    } catch (error) {
      pushToast(extractApiErrorMessage(error, "Could not save running session."), "error");
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleEdit(session: RunningLog) {
    setEditingId(session.id);
    setForm(toForm(session));
  }

  function handleCancelEdit() {
    setEditingId(null);
    setForm(initialForm);
  }

  async function handleDelete(session: RunningLog) {
    try {
      await runningApi.remove(session.id);
      setDeletedSession(session);
      pushToast("Running session deleted. You can undo this.", "info");
      await loadRuns();
      if (editingId === session.id) {
        handleCancelEdit();
      }
    } catch (error) {
      pushToast(extractApiErrorMessage(error, "Could not delete running session."), "error");
    }
  }

  async function handleUndoDelete() {
    if (!deletedSession) return;

    setIsUndoing(true);
    try {
      await runningApi.create({
        distanceKm: deletedSession.distanceKm,
        durationMinutes: deletedSession.durationMinutes,
        pace: deletedSession.pace,
        vo2Max: deletedSession.vo2Max,
        personalRecord: deletedSession.personalRecord,
      });
      setDeletedSession(null);
      pushToast("Running session restored.", "success");
      await loadRuns();
    } catch (error) {
      pushToast(extractApiErrorMessage(error, "Could not restore running session."), "error");
    } finally {
      setIsUndoing(false);
    }
  }

  // Calculate Best Pace
  const paces = sessions.map(s => parsePaceToDecimal(s.pace)).filter(p => p > 0);
  const bestPaceDecimal = paces.length > 0 ? Math.min(...paces) : 0;
  const bestPaceTotalSecs = Math.round(bestPaceDecimal * 60);
  const bestPaceStr = bestPaceDecimal > 0 ? `${Math.floor(bestPaceTotalSecs / 60)}:${String(bestPaceTotalSecs % 60).padStart(2, "0")} /km` : "N/A";

  // Average speed is total distance / total time (distance-weighted), so it
  // reconciles with average pace instead of a simple mean of session speeds.
  const totalDistanceKm = sessions.reduce((sum, s) => sum + (s.distanceKm || 0), 0);
  const totalDurationMinutes = sessions.reduce((sum, s) => sum + (s.durationMinutes || 0), 0);
  const avgSpeed = totalDurationMinutes > 0 ? (totalDistanceKm / (totalDurationMinutes / 60)).toFixed(1) : "0.0";



  return (
    <div className="app-page">
      <PageHeader
        eyebrow="Running tracker"
        title="Track pace, distance, duration, VO2 max, and personal records over time."
        description="Use weekly running progress graphs to spot consistency gains, efficiency improvements, and race-readiness trends."
        badge={isDemo ? "Demo read-only" : editingId ? "Editing run" : "Edit + delete enabled"}
      />

      {loadError ? (
        <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-app-danger/30 bg-app-danger/10 p-4 text-sm text-app-danger">
          <span>{loadError}</span>
          <Button type="button" variant="secondary" onClick={() => void loadWithRetry()}>Retry</Button>
        </div>
      ) : null}

      {isLoadingRuns ? <SectionSkeleton label="Loading running overview" rows={2} /> : <PageSummaryCard
        eyebrow="Running overview"
        title="Make every kilometre count."
        description="Distance, pace, and aerobic signals stay together so you can see whether consistency is turning into speed."
        value={`${sessions.reduce((sum, session) => sum + session.distanceKm, 0).toFixed(1)} km`}
        valueLabel="total distance logged"
        tone="blue"
        metrics={[
          { label: "Sessions", value: `${sessions.length}`, detail: sessions.length > 0 ? "In your running log" : "No runs logged yet" },
          { label: "Best pace", value: bestPaceStr, detail: "Fastest logged pace" },
          { label: "Average speed", value: `${avgSpeed} km/h`, detail: "Across logged runs" },
          { label: "Capture", value: isDemo ? "Read-only" : editingId ? "Editing" : "Ready", detail: isDemo ? "Demo runs cannot be edited" : sessions.length > 0 ? "Keep the trend moving" : "Add your first run" },
        ]}
        action="Jump to run form"
        onAction={() => document.querySelector<HTMLInputElement>('input[placeholder="Distance (km)"]')?.focus()}
      />}

      {deletedSession ? (
        <Card className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-app-text-soft">
              Deleted run:{" "}
              <span className="font-semibold text-app-text">
                {deletedSession.distanceKm} km ({deletedSession.pace})
              </span>
            </p>
            <Button type="button" variant="secondary" disabled={isUndoing} onClick={handleUndoDelete}>
              {isUndoing ? "Restoring..." : "Undo delete"}
            </Button>
          </div>
        </Card>
      ) : null}

      {/* Summary Stats Bar */}
      {isLoadingRuns ? <SectionSkeleton label="Loading running totals" rows={1} className="mb-6" /> : <section className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="editorial-card editorial-card--surface min-h-[140px] p-4 text-center">
          <p className="text-xs uppercase tracking-wider text-app-text-soft">Total Runs</p>
          <p className="mt-1 text-2xl font-bold text-app-text">{sessions.length}</p>
        </div>
        <div className="editorial-card editorial-card--surface min-h-[140px] p-4 text-center">
          <p className="text-xs uppercase tracking-wider text-app-text-soft">Total Distance</p>
          <p className="mt-1 text-2xl font-bold text-app-primary">
            {sessions.reduce((sum, s) => sum + s.distanceKm, 0).toFixed(1)} km
          </p>
        </div>
        <div className="editorial-card editorial-card--surface min-h-[140px] p-4 text-center">
          <p className="text-xs uppercase tracking-wider text-app-text-soft">Best Pace</p>
          <p className="mt-1 text-2xl font-bold text-app-accent">{bestPaceStr}</p>
        </div>
        <div className="editorial-card editorial-card--surface min-h-[140px] p-4 text-center">
          <p className="text-xs uppercase tracking-wider text-app-text-soft">Avg Speed</p>
          <p className="mt-1 text-2xl font-bold text-app-text">{avgSpeed} km/h</p>
        </div>
      </section>}

      <section className="grid gap-6 xl:grid-cols-[0.8fr_1.2fr]">
        <Card className="editorial-card editorial-card--surface min-h-[430px]">
          <p className="field-label">Run capture</p>
          <h3 className="mt-2 text-2xl font-semibold text-app-text">{editingId ? "Edit run" : "Log a run"}</h3>
          {isDemo ? <p className="mt-2 text-xs text-app-text-soft">Demo is read-only — run capture disabled.</p> : null}
          <fieldset disabled={isDemo} className="mt-5 grid gap-4 disabled:opacity-60">
            <Input
              placeholder="Distance (km)"
              value={form.distanceKm}
              onChange={(event) => {
                const val = event.target.value;
                setForm((current) => {
                  const next = { ...current, distanceKm: val };
                  next.pace = autoCalculatePace(next.distanceKm, next.durationMinutes);
                  return next;
                });
              }}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                placeholder="Duration (minutes)"
                value={form.durationMinutes}
                onChange={(event) => {
                  const val = event.target.value;
                  setForm((current) => {
                    const next = { ...current, durationMinutes: val };
                    next.pace = autoCalculatePace(next.distanceKm, next.durationMinutes);
                    return next;
                  });
                }}
              />
              <div className="flex items-center justify-center rounded-2xl border border-app-border bg-app-surface px-4 py-3 text-sm text-app-text-soft">
                Pace: {form.pace ? `${form.pace} /km` : "--:--"}
              </div>
            </div>
            <Input
              placeholder="VO2 max"
              value={form.vo2Max}
              onChange={(event) => setForm((current) => ({ ...current, vo2Max: event.target.value }))}
            />
            <div className="flex flex-wrap gap-3">
              <Button variant="secondary" type="button" onClick={handleSubmit} disabled={isSubmitting}>
                {isSubmitting ? "Saving..." : editingId ? "Update running session" : "Save running session"}
              </Button>
              {editingId ? (
                <Button variant="ghost" type="button" onClick={handleCancelEdit}>
                  Cancel edit
                </Button>
              ) : null}
            </div>
          </fieldset>
        </Card>

        <Card className="editorial-card editorial-card--surface min-h-[430px]">
          <p className="field-label">Progression</p>
          <h3 className="mt-2 text-2xl font-semibold text-app-text">Running history</h3>
          <div className="mt-5 grid gap-4">
            {isLoadingRuns ? (
              <div className="skeleton h-24" aria-label="Loading runs" />
            ) : sessions.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-app-border bg-app-surface-strong/80 p-5 text-sm text-app-text-soft">
                {loadError ? "Runs could not be loaded yet. Use Retry above." : "No runs logged yet. Start with your first session to build your performance history."}
              </div>
            ) : (
              sessions.map((session) => (
                <div key={session.id} className="surface-tile rounded-3xl p-5">
                  <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div>
                      <p className="text-sm text-app-text-soft">{session.durationMinutes} min session</p>
                      <h4 className="mt-1 text-xl font-semibold text-app-text">{session.distanceKm} km</h4>
                      <p className="mt-1 text-xs text-app-text-soft">
                        Pace {session.pace} · Speed {calculateSpeed(session.distanceKm, session.durationMinutes)} km/h · VO2 max {session.vo2Max}
                      </p>
                    </div>
                    {!isDemo ? (
                    <div className="flex gap-2">
                      <Button type="button" variant="ghost" onClick={() => handleEdit(session)}>
                        Edit
                      </Button>
                      <Button type="button" variant="secondary" onClick={() => handleDelete(session)}>
                        Delete
                      </Button>
                    </div>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </section>

      {/* Progress Charts Section */}
      {isLoadingRuns ? <SectionSkeleton label="Loading running charts" className="mt-6" /> : <section className="mt-6 grid gap-6 md:grid-cols-3">
        <Suspense fallback={runningChartFallback}><RechartsDistanceCard sessions={sessions} /></Suspense>
        <Suspense fallback={runningChartFallback}><RechartsPaceCard sessions={sessions} /></Suspense>
        <Suspense fallback={runningChartFallback}><RechartsSpeedCard sessions={sessions} /></Suspense>
      </section>}
    </div>
  );
}
