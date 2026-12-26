import Card from "./Card";
import Button from "./Button";

type SummaryMetric = {
  label: string;
  value: string;
  detail?: string;
};

type PageSummaryCardProps = {
  eyebrow: string;
  title: string;
  description: string;
  value: string;
  valueLabel: string;
  metrics: SummaryMetric[];
  tone?: "teal" | "plum" | "blue";
  action?: string;
  onAction?: () => void;
};

export default function PageSummaryCard({
  eyebrow,
  title,
  description,
  value,
  valueLabel,
  metrics,
  tone = "teal",
  action,
  onAction,
}: PageSummaryCardProps) {
  const toneClass = tone === "plum" ? "editorial-card--plum" : tone === "blue" ? "editorial-card--blue" : "";

  return (
    <Card className={`editorial-card ${toneClass} mb-6 min-h-[280px] border-white/10 bg-transparent`}>
      <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-3xl">
          <p className="field-label text-white/60">{eyebrow}</p>
          <h2 className="display-heading mt-4 text-[2rem] leading-tight text-white sm:text-4xl md:text-5xl">{title}</h2>
          <p className="mt-3 max-w-2xl text-sm leading-7 text-white/70">{description}</p>
          {action && onAction ? (
            <Button type="button" variant="ghost" className="mt-5 border-white/25 text-white hover:border-white/50 hover:bg-white/10" onClick={onAction}>
              {action}
            </Button>
          ) : null}
        </div>

        <div className="min-w-0 lg:min-w-[170px] lg:text-right">
          <p className="display-heading text-5xl text-white sm:text-6xl md:text-7xl">{value}</p>
          <p className="mt-1 text-sm font-semibold text-white/60">{valueLabel}</p>
        </div>
      </div>

      <div className="mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.slice(0, 4).map((metric) => (
          <div key={metric.label} className="rounded-2xl border border-white/15 bg-black/10 px-4 py-3">
            <p className="text-xs uppercase tracking-[0.16em] text-white/55">{metric.label}</p>
            <p className="mt-2 text-lg font-semibold text-white">{metric.value}</p>
            {metric.detail ? <p className="mt-1 text-xs leading-5 text-white/60">{metric.detail}</p> : null}
          </div>
        ))}
      </div>
    </Card>
  );
}
