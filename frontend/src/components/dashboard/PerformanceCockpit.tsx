import { useEffect, useState } from "react";
import Button from "../ui/Button";
import Card from "../ui/Card";
import ProgressBar from "../ui/ProgressBar";

function useAnimatedNumber(value: number, duration = 850) {
  const [displayValue, setDisplayValue] = useState(0);

  useEffect(() => {
    let frame = 0;
    let animationFrame = 0;
    const totalFrames = Math.max(1, Math.round(duration / 16));

    function tick() {
      frame += 1;
      const progress = Math.min(1, frame / totalFrames);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(Math.round(value * eased));

      if (progress < 1) {
        animationFrame = window.requestAnimationFrame(tick);
      }
    }

    tick();
    return () => window.cancelAnimationFrame(animationFrame);
  }, [duration, value]);

  return displayValue;
}

export function ReadinessCard({
  score,
  recovery,
  sleep,
  trainingLoad,
}: {
  score: number;
  recovery: number;
  sleep: number;
  trainingLoad: number;
}) {
  const animatedScore = useAnimatedNumber(score);
  const clampedScore = Math.min(100, Math.max(0, score));
  const status = clampedScore >= 80 ? "Ready for intensity" : clampedScore >= 60 ? "Monitor load" : "Prioritize recovery";
  const circumference = 2 * Math.PI * 76;
  const dashOffset = circumference - (clampedScore / 100) * circumference;

  return (
    <Card className="editorial-card min-h-[350px] border-white/10 bg-transparent">
      <div className="flex flex-col gap-7 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <p className="field-label">Today&apos;s readiness</p>
            <span className="rounded-full border border-app-accent/25 bg-app-accent/12 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-app-accent">
              Live signal
            </span>
          </div>
          <h3 className="display-heading mt-4 max-w-xl text-5xl text-white">{status}</h3>
          <p className="mt-3 max-w-xl text-sm leading-6 text-white/68">
            Your current state blends performance score, sleep, recovery, and training load into one action signal.
          </p>
        </div>
        <div className="relative mx-auto h-48 w-48 shrink-0">
          <svg className="h-48 w-48 -rotate-90" viewBox="0 0 180 180">
            <circle cx="90" cy="90" r="76" className="fill-none stroke-app-muted" strokeWidth="14" />
            <circle
              cx="90"
              cy="90"
              r="76"
              className="fill-none stroke-app-accent transition-all duration-1000"
              strokeLinecap="round"
              strokeWidth="14"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <div className="absolute inset-0 grid place-items-center text-center">
            <div>
              <p className="display-heading text-6xl text-white">{animatedScore}</p>
              <p className="text-sm font-semibold text-white/58">/ 100</p>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          { label: "Recovery", value: recovery, suffix: "%" },
          { label: "Sleep", value: sleep, suffix: "%" },
          { label: "HRV", value: 8, suffix: "%" },
          { label: "Fatigue", value: 18, suffix: "%", text: "Low" },
          { label: "Training Load", value: trainingLoad, suffix: "%" },
        ].map((item) => (
          <div key={item.label} className="editorial-metric">
            <p className="field-label">{item.label}</p>
            <p className="mt-2 text-xl font-bold text-white">{item.text ?? `${item.value}${item.suffix}`}</p>
            <div className="mt-3">
              <ProgressBar value={item.text ? 82 : item.value} />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

export function PremiumMetricCard({
  label,
  value,
  target,
  trend,
  progress,
  emptyAction,
}: {
  label: string;
  value: string;
  target: string;
  trend: string;
  progress: number;
  emptyAction?: string;
}) {
  const hasData = progress > 0;
  const cardTone = label === "Sleep" ? "editorial-card--plum" : label === "Hydration" ? "editorial-card--blue" : "";

  return (
    <Card className={`editorial-card min-h-40 ${cardTone}`}>
      <div className="flex h-full flex-col">
        <div className="flex items-start justify-between gap-3">
          <p className="field-label">{label}</p>
          <span className={`h-2.5 w-2.5 rounded-full ${hasData ? "bg-app-success" : "bg-app-border"}`} />
        </div>
        {hasData ? (
          <>
            <p className="mt-4 text-3xl font-black text-white">{value}</p>
            <p className="mt-1 text-sm text-white/62">Target {target}</p>
            <div className="mt-5">
              <ProgressBar value={progress} />
            </div>
            <p className="mt-3 text-xs font-semibold text-app-accent">{trend}</p>
          </>
        ) : (
          <div className="mt-5">
            <p className="text-lg font-semibold text-white">No data yet</p>
            <p className="mt-2 text-sm leading-6 text-white/68">{emptyAction ?? "Log your first entry to activate this metric."}</p>
          </div>
        )}
      </div>
    </Card>
  );
}

export function AIInsightCard({ insight }: { insight: string }) {
  return (
    <Card className="editorial-card editorial-card--blue border-white/10 bg-transparent">
      <div className="flex items-start gap-4">
        <span className="relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-app-accent/16 text-sm font-black text-app-accent">
          ✦
          <span className="absolute inset-0 rounded-2xl border border-app-accent/25 animate-pulse" />
        </span>
        <div>
          <p className="field-label">AI Coach</p>
          <h3 className="display-heading mt-2 text-4xl text-white">Your body is ready for focused work.</h3>
          <p className="mt-3 text-sm leading-7 text-white/68">{insight}</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="editorial-metric">
              <p className="field-label">Recommended</p>
              <p className="mt-2 font-semibold text-white">Football or intervals · 75-90 min</p>
            </div>
            <div className="editorial-metric">
              <p className="field-label">Recovery</p>
              <p className="mt-2 font-semibold text-white">Hydrate + 40g protein post session</p>
            </div>
          </div>
          <Button className="mt-5" variant="ghost" type="button">
            View recommendation
          </Button>
        </div>
      </div>
    </Card>
  );
}

export function TrainingTimeline() {
  const [selectedTime, setSelectedTime] = useState("17:30");
  const items = [
    { time: "08:00", title: "Breakfast", detail: "35g protein · steady carbs", action: "Prioritize protein early so the evening session is fueled without a heavy pre-training meal." },
    { time: "17:30", title: "Training", detail: "Football · 90 min · high intensity", action: "Keep the main block around RPE 7-8 and stop if sprint quality drops sharply." },
    { time: "20:00", title: "Recovery", detail: "Mobility + 30g protein", action: "Pair fluids with electrolytes and finish with a short mobility reset." },
    { time: "23:30", title: "Sleep target", detail: "8h target · reduce screen time", action: "Start wind-down 45 minutes before bed to protect tomorrow's readiness." },
  ];
  const selectedItem = items.find((item) => item.time === selectedTime) ?? items[0];

  return (
    <Card>
      <p className="field-label">Today&apos;s plan</p>
      <h3 className="mt-2 text-2xl font-bold text-app-text">Status → action</h3>
      <div className="mt-6 grid gap-3">
        {items.map((item) => (
          <button
            key={item.time}
            type="button"
            className={`surface-tile text-left focus-ring hover:translate-x-1 ${selectedTime === item.time ? "border-app-primary/45 bg-app-primary/8" : ""}`}
            onClick={() => setSelectedTime(item.time)}
            aria-pressed={selectedTime === item.time}
          >
            <div className="flex gap-4">
              <span className="w-14 shrink-0 text-sm font-bold text-app-primary">{item.time}</span>
              <div>
                <p className="font-semibold text-app-text">{item.title}</p>
                <p className="mt-1 text-sm text-app-text-soft">{item.detail}</p>
              </div>
            </div>
          </button>
        ))}
      </div>
      <div className="mt-4 rounded-2xl border border-app-primary/25 bg-app-primary/8 p-4">
        <p className="text-sm font-bold text-app-text">{selectedItem.title} detail</p>
        <p className="mt-2 text-sm leading-6 text-app-text-soft">{selectedItem.action}</p>
      </div>
    </Card>
  );
}

export function TrainingHeatmap() {
  const days = [
    { label: "Mon", level: "Moderate", className: "bg-app-success/70" },
    { label: "Tue", level: "Hard", className: "bg-app-accent" },
    { label: "Wed", level: "Light", className: "bg-app-success/35" },
    { label: "Thu", level: "Hard", className: "bg-app-accent" },
    { label: "Fri", level: "Very hard", className: "bg-app-warning" },
    { label: "Sat", level: "Recover", className: "bg-app-danger/80" },
    { label: "Sun", level: "Rest", className: "bg-app-muted" },
  ];

  return (
    <Card>
      <p className="field-label">Weekly progress</p>
      <h3 className="mt-2 text-xl font-bold text-app-text">Training consistency</h3>
      <div className="mt-5 grid grid-cols-7 gap-2">
        {days.map((day) => (
          <button key={day.label} type="button" className="focus-ring group">
            <span className="block text-center text-xs font-semibold text-app-text-soft">{day.label}</span>
            <span className={`mt-2 block aspect-square rounded-xl border border-app-border/55 ${day.className} transition group-hover:-translate-y-1`} />
            <span className="mt-2 block truncate text-center text-[10px] text-app-text-soft">{day.level}</span>
          </button>
        ))}
      </div>
    </Card>
  );
}

export function AchievementStrip() {
  return (
    <div className="editorial-strip grid gap-3 lg:grid-cols-3">
      {[
        { label: "7 day streak", detail: "Training consistency reached 92%." },
        { label: "New PB", detail: "5K personal best trend detected." },
        { label: "Protein target", detail: "On track for today's macro goal." },
      ].map((item) => (
        <Card key={item.label} className="border-white/55 bg-white/52 py-4 shadow-none hover:bg-white/72">
          <p className="field-label">{item.label}</p>
          <p className="mt-2 text-sm text-app-text-soft">{item.detail}</p>
        </Card>
      ))}
    </div>
  );
}
