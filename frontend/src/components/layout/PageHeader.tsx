import Badge from "../ui/Badge";

interface PageHeaderProps {
  eyebrow: string;
  title: string;
  description: string;
  badge?: string;
}

export default function PageHeader({ eyebrow, title, description, badge }: PageHeaderProps) {
  return (
    <div className="mb-8 flex flex-col gap-5 rounded-[2rem] border border-app-border/70 bg-app-surface/42 p-4 backdrop-blur-md sm:p-5 md:flex-row md:items-end md:justify-between md:p-8">
      <div className="max-w-3xl">
        <p className="text-xs font-semibold uppercase text-app-text-soft [letter-spacing:0.2em]">{eyebrow}</p>
        <h1 className="display-heading mt-3 max-w-4xl text-[2rem] leading-[0.98] sm:text-4xl md:leading-[0.94] text-app-text md:text-6xl">{title}</h1>
        <p className="mt-4 max-w-2xl text-sm leading-7 text-app-text-soft md:text-base">{description}</p>
      </div>
      {badge ? <Badge>{badge}</Badge> : null}
    </div>
  );
}
