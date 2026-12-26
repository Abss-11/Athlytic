export default function SectionSkeleton({ label = "Loading section", rows = 3, className = "" }: { label?: string; rows?: number; className?: string }) {
  return (
    <div className={`grid gap-4 ${className}`} role="status" aria-label={label} aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => <div key={i} className="skeleton h-24" />)}
    </div>
  );
}
