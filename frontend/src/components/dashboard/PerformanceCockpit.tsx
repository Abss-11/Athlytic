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
  score: number | null;
  recovery: number | null;
  sleep: number | null;
  trainingLoad: number | null;
}) {
  const animatedScore = useAnimatedNumber(score ?? 0);
  const clampedScore = score === null ? 0 : Math.min(100, Math.max(0, score));
  const status = score === null ? "Not enough data" : clampedScore >= 80 ? "Ready for intensity" : clampedScore >= 60 ? "Monitor load" : "Review recovery";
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
              <p className="display-heading text-5xl text-white">{score === null ? "—" : animatedScore}</p>
              <p className="text-sm font-semibold text-white/58">{score === null ? "log sleep + training" : "/ 100"}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          { label: "Recovery", value: recovery, suffix: "%" },
          { label: "Sleep", value: sleep, suffix: "%" },
          { label: "Recovery signal", value: score, suffix: "%" },
          {
            label: "Fatigue",
            value: trainingLoad,
            suffix: "%",
            text: trainingLoad === null ? "Not enough data" : trainingLoad < 45 ? "Low" : trainingLoad < 75 ? "Moderate" : "High",
          },
          { label: "Training Load", value: trainingLoad, suffix: "%" },
        ].map((item) => (
          <div key={item.label} className="editorial-metric">
            <p className="field-label">{item.label}</p>
            <p className="mt-2 text-xl font-bold text-white">{item.text ?? (item.value === null ? "Not enough data" : `${item.value}${item.suffix}`)}</p>
            <div className="mt-3">
              <ProgressBar value={typeof item.value === "number" ? item.value : 0} />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

export function RecoverySignalCards({
  readiness,
  sleep,
  trainingLoad,
  bodyBattery,
}: {
  readiness: number | null;
  sleep: number | null;
  trainingLoad: number | null;
  bodyBattery: number | null;
}) {
  const stress = trainingLoad;
  const stressStatus = stress === null ? "Not enough data" : stress < 50 ? "Low" : "Watch";
  const signalStatus = readiness === null ? "Not enough data" : readiness >= 80 ? "Ready" : readiness >= 60 ? "Balanced" : "Review";

  return (
    <div className="grid gap-6">
      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <Card className="editorial-card editorial-card--plum min-h-[310px] border-white/10 bg-transparent">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="field-label">Recovery signal</p>
              <p className="mt-1 text-sm text-white/62">Readiness from your logged sleep and recent load</p>
            </div>
            <span className="rounded-full border border-app-accent/25 bg-app-accent/12 px-3 py-1.5 text-xs font-semibold text-app-accent">
              {signalStatus}
            </span>
          </div>
          <div className="mt-7 flex items-end justify-between gap-6">
            <div>
            <p className="display-heading text-6xl text-white">{readiness === null ? "—" : readiness}</p>
            <p className="text-sm font-semibold text-white/62">{readiness === null ? "log sleep + training" : "readiness / 100"}</p>
            </div>
            <p className="max-w-[150px] text-right text-sm leading-6 text-white/68">{sleep === null ? "Not enough sleep data" : `${sleep}% sleep consistency`} · {trainingLoad === null ? "no load data" : `${trainingLoad}% load`}</p>
          </div>
          <svg className="mt-5 h-24 w-full" viewBox="0 0 640 120" preserveAspectRatio="none" aria-label="HRV trend chart" role="img">
            <defs>
              <linearGradient id="pulse-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#ff9f9a" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#ff9f9a" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d="M0 94 C45 78 65 52 110 70 S175 100 220 48 S280 76 330 50 S390 84 430 62 S480 28 530 54 S590 72 640 28 L640 120 L0 120 Z" fill="url(#pulse-fill)" />
            <path d="M0 94 C45 78 65 52 110 70 S175 100 220 48 S280 76 330 50 S390 84 430 62 S480 28 530 54 S590 72 640 28" fill="none" stroke="#ffd3c8" strokeWidth="4" strokeLinecap="round" />
          </svg>
          <div className="mt-2 flex justify-between text-[10px] font-semibold uppercase tracking-[0.16em] text-white/45">
            <span>11P</span><span>7A</span>
          </div>
        </Card>

        <Card className="editorial-card editorial-card--blue min-h-[310px] border-white/10 bg-transparent">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="field-label">Daily stress</p>
              <p className="mt-1 text-sm text-white/62">How today&apos;s load is landing</p>
            </div>
            <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white/75">{stressStatus}</span>
          </div>
          <p className="display-heading mt-8 text-6xl text-white">{stress === null ? "—" : stress}</p>
          <p className="text-sm font-semibold text-white/62">{stress === null ? "load signal unavailable" : "load score"}</p>
          <div className="mt-7"><ProgressBar value={stress ?? 0} /></div>
          <p className="mt-4 text-sm leading-6 text-white/62">Calculated from today&apos;s logged workout duration and running distance.</p>
        </Card>
      </div>

      <Card className="editorial-card min-h-[245px] border-white/10 bg-transparent">
          <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="field-label">Body battery</p>
            <p className="mt-1 text-sm text-white/62">The same canonical readiness signal used across the dashboard</p>
          </div>
        </div>
        <div className="mt-7 grid gap-6 md:grid-cols-[0.7fr_1fr_0.7fr] md:items-end">
          <div>
            <p className="field-label">Charged</p>
            <p className="display-heading mt-2 text-5xl text-white">{bodyBattery === null ? "—" : `+${bodyBattery}`}</p>
            <p className="mt-2 text-sm text-white/62">{bodyBattery === null ? "Log sleep and training first" : "readiness / 100"}</p>
          </div>
          <div><ProgressBar value={bodyBattery ?? 0} /></div>
          <div className="text-right">
            <p className="field-label">Drained</p>
            <p className="display-heading mt-2 text-5xl text-white">{trainingLoad === null ? "—" : `-${trainingLoad}`}</p>
            <p className="mt-2 text-sm text-white/62">{trainingLoad === null ? "No load data" : "training load"}</p>
          </div>
        </div>
      </Card>
    </div>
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

export function AIInsightCard({ insight, hasActivity, onOpen, disclaimer }: { insight: string; hasActivity: boolean; onOpen: (path: string) => void; disclaimer?: string }) {
  const heading = hasActivity ? "Your next performance action is clear." : "Build your first performance signal.";
  const recommendation = hasActivity ? "Keep the next session controlled and review the trend after it is logged." : "Log one meal, workout, run, or sleep entry to activate recommendations.";
  const recovery = hasActivity ? "Use sleep and hydration to protect tomorrow's readiness." : "Add sleep hours so recovery advice is based on your real day.";
  return (
    <Card className="editorial-card editorial-card--blue border-white/10 bg-transparent">
      <div className="flex items-start gap-4">
        <span className="relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-app-accent/16 text-sm font-black text-app-accent">
          ✦
          <span className="absolute inset-0 rounded-2xl border border-app-accent/25 animate-pulse" />
        </span>
        <div>
          <p className="field-label">AI Coach</p>
          <h3 className="display-heading mt-2 text-4xl text-white">{heading}</h3>
          <p className="mt-3 text-sm leading-7 text-white/68">{insight}</p>
          <p className="mt-3 text-xs leading-5 text-white/48">{disclaimer ?? "Athlytic provides performance context, not medical diagnosis."}</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="editorial-metric">
              <p className="field-label">Recommended</p>
              <p className="mt-2 font-semibold text-white">{recommendation}</p>
            </div>
            <div className="editorial-metric">
              <p className="field-label">Recovery</p>
              <p className="mt-2 font-semibold text-white">{recovery}</p>
            </div>
          </div>
          <Button className="mt-5" variant="ghost" type="button" onClick={() => onOpen(hasActivity ? "/reports" : "/nutrition")}>
            {hasActivity ? "View reports" : "Start with nutrition"}
          </Button>
        </div>
      </div>
    </Card>
  );
}

export function TrainingTimeline({
  hasMeal,
  hasWorkout,
  hasSleep,
  onOpen,
}: {
  hasMeal: boolean;
  hasWorkout: boolean;
  hasSleep: boolean;
  onOpen: (path: string) => void;
}) {
  const [selectedTime, setSelectedTime] = useState("17:30");
  const [showAll, setShowAll] = useState(false);
  const items = [
    { time: "08:00", title: hasMeal ? "Nutrition logged" : "Log a meal", detail: hasMeal ? "Today's fueling is on the board" : "Add calories and macros", date: "Today", difficulty: hasMeal ? "Done" : "Next", icon: "✦", path: "/nutrition", action: hasMeal ? "Review your meal totals and compare them with your personalized macro targets." : "Add your first meal so the dashboard can calculate your remaining fuel target." },
    { time: "17:30", title: hasWorkout ? "Training logged" : "Log a workout", detail: hasWorkout ? "Today's session is captured" : "Sets, reps, and load", date: "Today", difficulty: hasWorkout ? "Done" : "Next", icon: "↗", path: "/workouts", action: hasWorkout ? "Review the session and compare average set weight across your exercises." : "Log the session one set at a time so workout volume and readiness stay meaningful." },
    { time: "20:00", title: "Recovery reset", detail: "Mobility + hydration", date: "Today", difficulty: "Easy", icon: "◌", path: "/dashboard", action: "Pair fluids with a short mobility reset after training to protect tomorrow's readiness." },
    { time: "23:30", title: hasSleep ? "Sleep logged" : "Log sleep", detail: hasSleep ? "Recovery data is available" : "Protect an 8h target", date: "Tonight", difficulty: hasSleep ? "Done" : "Priority", icon: "☾", path: "/dashboard", action: hasSleep ? "Review today versus yesterday and adjust the next training block if sleep is trending down." : "Start wind-down 45 minutes before bed, then add your sleep hours in the dashboard tracker." },
  ];
  const selectedItem = items.find((item) => item.time === selectedTime) ?? items[0];
  const visibleItems = showAll ? items : items.slice(0, 3);

  return (
    <Card className="editorial-card min-h-[390px] border-white/10 bg-transparent">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="field-label">Today&apos;s plan</p>
          <h3 className="mt-2 text-3xl font-bold text-white">Schedule</h3>
        </div>
        <Button type="button" variant="ghost" className="border-white/20 bg-white/10 text-white hover:bg-white/20" onClick={() => setShowAll((current) => !current)}>
          {showAll ? "Show less" : "View all"}
        </Button>
      </div>
      <div className="mt-6 grid gap-3">
        {visibleItems.map((item) => (
          <button
            key={item.time}
            type="button"
            className={`editorial-metric flex items-center gap-3 text-left focus-ring hover:-translate-y-0.5 ${selectedTime === item.time ? "border-white/30 bg-white/15" : ""}`}
            onClick={() => setSelectedTime(item.time)}
            aria-pressed={selectedTime === item.time}
          >
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-cyan-100 text-lg text-slate-900">{item.icon}</div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-3">
                <p className="truncate font-semibold text-white">{item.title}</p>
                <span className="shrink-0 text-sm font-bold text-white">{item.date}</span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-3">
                <p className="text-sm text-white/62">{item.detail}</p>
                <span className="shrink-0 text-xs font-semibold text-white/62">{item.difficulty}</span>
              </div>
            </div>
          </button>
        ))}
      </div>
      <div className="mt-4 rounded-2xl border border-white/10 bg-black/10 p-4">
        <p className="text-sm font-bold text-white">{selectedItem.title} detail</p>
        <p className="mt-2 text-sm leading-6 text-white/62">{selectedItem.action}</p>
        <Button type="button" variant="ghost" className="mt-3 border-white/20 bg-white/10 text-white hover:bg-white/20" onClick={() => onOpen(selectedItem.path)}>
          Open {selectedItem.path === "/nutrition" ? "nutrition" : selectedItem.path === "/workouts" ? "workouts" : "dashboard"}
        </Button>
      </div>
    </Card>
  );
}

export function TrainingHeatmap({ values = [], labels = [] }: { values?: number[]; labels?: string[] }) {
  const [selectedDay, setSelectedDay] = useState(0);
  const fallbackLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const days = fallbackLabels.map((fallbackLabel, index) => {
    const label = labels[index] || fallbackLabel;
    const value = Number(values[index] || 0);
    const level = value === 0 ? "No log" : value < 30 ? "Light" : value < 70 ? "Moderate" : "Hard";
    const className = value === 0 ? "bg-app-muted" : value < 30 ? "bg-app-success/35" : value < 70 ? "bg-app-success/70" : "bg-app-accent";
    return { label, level, value, className };
  });

  return (
    <Card>
      <p className="field-label">Weekly progress</p>
      <h3 className="mt-2 text-xl font-bold text-app-text">Training consistency</h3>
      <div className="mt-5 grid grid-cols-7 gap-2">
        {days.map((day, index) => (
          <button key={day.label} type="button" className={`focus-ring group rounded-2xl p-1 ${selectedDay === index ? "bg-app-surface-strong" : ""}`} onClick={() => setSelectedDay(index)} aria-pressed={selectedDay === index}>
            <span className="block text-center text-xs font-semibold text-app-text-soft">{day.label}</span>
            <span className={`mt-2 block aspect-square rounded-xl border border-app-border/55 ${day.className} transition group-hover:-translate-y-1`} />
            <span className="mt-2 block truncate text-center text-[10px] text-app-text-soft">{day.level}</span>
          </button>
        ))}
      </div>
      <p className="mt-4 text-sm text-app-text-soft">{days[selectedDay].label}: {days[selectedDay].value > 0 ? `${days[selectedDay].value} min logged` : "No workout logged yet"} · {days[selectedDay].level}</p>
    </Card>
  );
}

export function AchievementStrip({
  hasMeal,
  hasWorkout,
  hasRun,
  hasSleep,
  onOpen,
}: {
  hasMeal: boolean;
  hasWorkout: boolean;
  hasRun: boolean;
  hasSleep: boolean;
  onOpen: (path: string) => void;
}) {
  const loggedCount = [hasMeal, hasWorkout, hasRun, hasSleep].filter(Boolean).length;
  const nextAction = !hasMeal ? "Log a meal to activate fueling progress." : !hasWorkout ? "Log a workout to activate training load." : !hasSleep ? "Log sleep to activate recovery context." : "Review your weekly report for the next adjustment.";
  return (
    <div className="editorial-strip grid gap-3 lg:grid-cols-3">
      {[
        { label: "Today's coverage", detail: `${loggedCount}/4 core signals logged: meals, workouts, runs, and sleep.`, path: "/dashboard" },
        { label: "Next best action", detail: nextAction, path: !hasMeal ? "/nutrition" : !hasWorkout ? "/workouts" : !hasSleep ? "/dashboard" : "/reports" },
        { label: "Momentum", detail: loggedCount === 0 ? "No streak yet. Start with one honest entry today." : `${loggedCount} signal${loggedCount === 1 ? "" : "s"} active today. Keep logging to build a real trend.`, path: "/reports" },
      ].map((item) => (
        <Card key={item.label} className="border-white/55 bg-white/52 py-4 shadow-none hover:bg-white/72">
          <p className="field-label">{item.label}</p>
          <p className="mt-2 text-sm text-app-text-soft">{item.detail}</p>
          <button type="button" className="mt-3 text-xs font-bold uppercase tracking-[0.14em] text-app-primary" onClick={() => onOpen(item.path)}>
            Open
          </button>
        </Card>
      ))}
    </div>
  );
}
