import Card from "./Card";
import Button from "./Button";

export default function SummaryCard({
  eyebrow,
  title,
  value,
  detail,
  action,
  onAction,
}: {
  eyebrow: string;
  title: string;
  value: string;
  detail: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <Card className="editorial-card editorial-card--surface min-h-[190px]">
      <p className="field-label">{eyebrow}</p>
      <div className="mt-3 flex items-end justify-between gap-4">
        <h2 className="text-xl font-semibold text-app-text">{title}</h2>
        <p className="display-heading text-4xl text-app-primary">{value}</p>
      </div>
      <p className="mt-3 text-sm leading-6 text-app-text-soft">{detail}</p>
      {action && onAction ? (
        <Button type="button" variant="ghost" className="mt-4" onClick={onAction}>
          {action}
        </Button>
      ) : null}
    </Card>
  );
}
