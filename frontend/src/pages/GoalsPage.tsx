import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { goalApi } from "../api/api";
import PageHeader from "../components/layout/PageHeader";
import Card from "../components/ui/Card";
import ProgressBar from "../components/ui/ProgressBar";
import Input from "../components/ui/Input";
import Button from "../components/ui/Button";
import PageSummaryCard from "../components/ui/PageSummaryCard";
import SectionSkeleton from "../components/ui/Skeleton";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";
import { extractApiErrorMessage, isPositiveNumber } from "../lib/validation";

export default function GoalsPage() {
  const { pushToast } = useToast();
  const { user } = useAuth();
  const isDemo = Boolean(user?.isDemo);
  const [form, setForm] = useState({
    title: "",
    targetValue: "",
    deadline: "",
  });
  const [items, setItems] = useState<
    { id: string; title: string; currentValue: number; targetValue: number; unit: string; current: string; target: string; progress: number; isActive: boolean; source?: string }[]
  >([]);
  const [isLoading, setIsLoading] = useState(true);
  const [progressDrafts, setProgressDrafts] = useState<Record<string, string>>({});

  const loadGoals = useCallback(async () => {
      try {
        const response = await goalApi.list();
        setItems(
          response.data.goals.map((goal: { id: string; title: string; currentValue: number; targetValue: number; unit: string; source?: string; isActive?: boolean }) => ({
            id: goal.id,
            title: goal.title,
            currentValue: goal.currentValue,
            targetValue: goal.targetValue,
            unit: goal.unit,
            current: `${goal.currentValue}${goal.unit}`,
            target: `${goal.targetValue}${goal.unit}`,
            progress: Math.min(100, Math.round((goal.currentValue / goal.targetValue) * 100)),
            source: goal.source,
            isActive: goal.isActive ?? goal.currentValue < goal.targetValue,
          }))
        );
      } catch (error) {
        if (!axios.isAxiosError(error)) {
          console.error(error);
        }
      } finally { setIsLoading(false); }
  }, []);

  useEffect(() => {
    // Initial fetch; state updates happen after the awaited request.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadGoals();
    // Coach-assigned goals appear without a manual reload when the athlete
    // returns to the tab/app.
    const refresh = () => { if (document.visibilityState === "visible") void loadGoals(); };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [loadGoals]);

  async function handleSubmit() {
    if (!form.title.trim() || !isPositiveNumber(form.targetValue)) {
      pushToast("Enter a goal name and a valid target value.", "error");
      return;
    }

    const payload = {
      title: form.title.trim(),
      category: /run|km|distance/i.test(form.title) ? "running" : /protein|calorie|nutrition/i.test(form.title) ? "nutrition" : "strength",
      targetValue: Number(form.targetValue),
      currentValue: 0,
      unit: /run|km|distance/i.test(form.title) ? "km" : /protein/i.test(form.title) ? "g" : /calorie/i.test(form.title) ? "kcal" : "kg",
      deadline: form.deadline,
    };

    let response; try { response = await goalApi.create(payload); } catch (error) { pushToast(extractApiErrorMessage(error, "Could not create goal. Try again."),"error"); return; }
    setItems((current) => [
      {
        id: response.data.id,
        title: response.data.title,
        currentValue: 0,
        targetValue: response.data.targetValue,
        unit: response.data.unit,
        current: `0${response.data.unit}`,
        target: `${response.data.targetValue}${response.data.unit}`,
        progress: 0,
        source: response.data.source,
        isActive: true,
      },
      ...current,
    ]);
    setForm({ title: "", targetValue: "", deadline: "" });
    pushToast("Goal created successfully.", "success");
  }

  async function handleProgressUpdate(goalId: string) {
    const draft = progressDrafts[goalId]; if (!draft?.trim()) { pushToast("Enter a valid progress value.", "error"); return; } const nextValue = Number(draft);
    if (!Number.isFinite(nextValue) || nextValue < 0) {
      pushToast("Enter a valid progress value.", "error");
      return;
    }

    const previous = items;
    setItems((current) => current.map((item) => item.id === goalId ? { ...item, currentValue: nextValue, current: `${nextValue}${item.unit}`, progress: Math.min(100, Math.round((nextValue / item.targetValue) * 100)), isActive: nextValue < item.targetValue } : item));
    try {
      const response = await goalApi.updateProgress(goalId, nextValue);
      const updated = response.data;
      setItems((current) => current.map((item) => item.id === goalId ? {
        ...item,
        currentValue: updated.currentValue,
        current: `${updated.currentValue}${item.unit}`,
        progress: Math.min(100, Math.round((updated.currentValue / item.targetValue) * 100)),
        isActive: updated.isActive,
      } : item));
      setProgressDrafts((current) => ({ ...current, [goalId]: "" }));
      pushToast("Goal progress updated.", "success");
    } catch (error) {
      setItems(previous);
      pushToast(axios.isAxiosError(error) ? error.response?.data?.message || "Could not update goal progress." : "Could not update goal progress.", "error");
    }
  }

  const activeItems = items.filter((item) => item.isActive);

  return (
    <div className="app-page">
      <PageHeader
        eyebrow="Goal tracking"
        title="Build measurable targets around nutrition, strength, body composition, and training volume."
        description="Set goals for protein, calories, gym frequency, running distance, body weight, and strength targets with visual progress indicators."
        badge={isLoading ? "Loading goals" : `${activeItems.length} active goals`}
      />

      {isLoading ? <SectionSkeleton label="Loading goals" rows={2} /> : <PageSummaryCard
        eyebrow="Goals overview"
        title="Give the next block a direction."
        description="Your goals turn daily logs into a measurable plan. Create a target with a deadline, then let the scoreboard show the distance left."
        value={`${activeItems.length}`}
        valueLabel="active goals"
        tone="plum"
        metrics={[
          { label: "Average progress", value: activeItems.length > 0 ? `${Math.round(activeItems.reduce((sum, item) => sum + item.progress, 0) / activeItems.length)}%` : "0%", detail: activeItems.length > 0 ? "Across active goals" : "No active targets" },
          { label: "Closest target", value: activeItems.length > 0 ? `${Math.max(...activeItems.map((item) => item.progress))}%` : "0%", detail: activeItems.length > 0 ? "Most advanced active goal" : "Create a goal to begin" },
          { label: "Completed", value: `${items.filter((item) => item.progress >= 100).length}`, detail: "Goals at 100%" },
          { label: "Builder", value: isDemo ? "Read-only" : "Ready", detail: isDemo ? "Demo goals cannot be edited" : "Add a measurable target" },
        ]}
        action="Jump to goal form"
        onAction={() => document.querySelector<HTMLInputElement>('input[placeholder="Goal name"]')?.focus()}
      />}

      <section className="grid gap-6 xl:grid-cols-[0.78fr_1.22fr]">
        <Card className="editorial-card editorial-card--surface min-h-[360px]">
          <p className="field-label">Goal builder</p>
          <h3 className="mt-2 text-2xl font-semibold text-app-text">Create a goal</h3>
          {isDemo ? <p className="mt-2 text-xs text-app-text-soft">Demo is read-only — goal builder disabled.</p> : null}
          <fieldset disabled={isDemo} className="mt-5 grid gap-4 disabled:opacity-60">
            <Input placeholder="Goal name" value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} />
            <Input
              placeholder="Target value"
              value={form.targetValue}
              onChange={(event) => setForm((current) => ({ ...current, targetValue: event.target.value }))}
            />
            <Input placeholder="Deadline" value={form.deadline} onChange={(event) => setForm((current) => ({ ...current, deadline: event.target.value }))} />
            <Button type="button" onClick={handleSubmit}>
              Create goal
            </Button>
          </fieldset>
        </Card>

        <Card className="editorial-card editorial-card--surface min-h-[360px]">
          <p className="field-label">Scoreboard</p>
          <h3 className="mt-2 text-2xl font-semibold text-app-text">Active goals</h3>
          <div className="mt-5 grid gap-5">
            {isLoading ? <SectionSkeleton label="Loading active goals" /> : activeItems.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-app-border bg-app-surface-strong/80 p-5 text-sm text-app-text-soft">
                {items.length === 0 ? "No goals created yet. Add your first target to begin tracking progress." : "No active goals remain. Completed or expired goals stay out of this count."}
              </div>
            ) : (
              activeItems.map((goal) => (
                <div key={goal.id} className="surface-tile">
                  <div className="mb-2 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-app-text">{goal.title}</p>
                      {goal.source === "coach" ? <p className="text-xs font-semibold uppercase tracking-[0.12em] text-app-primary">Coach-assigned</p> : null}
                      <p className="text-sm text-app-text-soft">
                        {goal.current} of {goal.target}
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-app-text">{goal.progress}%</span>
                  </div>
                  <ProgressBar value={goal.progress} />
                  {!isDemo ? <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Input
                      type="number"
                      min="0"
                      placeholder="Update progress"
                      value={progressDrafts[goal.id] || ""}
                      onChange={(event) => setProgressDrafts((current) => ({ ...current, [goal.id]: event.target.value }))}
                      className="max-w-44"
                    />
                    <Button type="button" variant="ghost" onClick={() => void handleProgressUpdate(goal.id)}>Update progress</Button>
                  </div> : null}
                </div>
              ))
            )}
          </div>
        </Card>
      </section>
    </div>
  );
}
