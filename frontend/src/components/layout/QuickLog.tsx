import { Link } from "react-router-dom";
import Button from "../ui/Button";

export default function QuickLog({
  isOpen,
  onClose,
  onOpen,
}: {
  isOpen: boolean;
  onClose: () => void;
  onOpen: () => void;
}) {
  const actions = [
    { label: "Workout", icon: "W", path: "/workouts" },
    { label: "Run", icon: "R", path: "/running" },
    { label: "Meal", icon: "M", path: "/nutrition" },
    { label: "Sleep", icon: "S", path: "/dashboard" },
    { label: "Goal", icon: "G", path: "/goals" },
    { label: "Note", icon: "N", path: "/community" },
  ];

  return (
    <>
      <button
        type="button"
        onClick={onOpen}
        className="focus-ring fixed bottom-7 right-5 z-[80] hidden h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-app-accent to-app-primary text-3xl font-semibold text-slate-950 shadow-lift transition hover:-translate-y-1 active:scale-95 md:grid"
        aria-label="Open quick log"
      >
        +
      </button>

      {isOpen ? (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-950/60 p-4 backdrop-blur-sm md:items-center">
          <div className="glass-panel w-full max-w-lg animate-[page-in_260ms_ease-out_both] p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="field-label">Log activity</p>
                <h3 className="mt-2 text-2xl font-bold text-app-text">Capture the next signal</h3>
                <p className="mt-1 text-sm text-app-text-soft">Fast entry keeps Athlytic useful without slowing down training.</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="focus-ring rounded-2xl border border-app-border bg-app-surface px-3 py-2 text-sm font-semibold text-app-text"
              >
                Close
              </button>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {actions.map((action) => (
                <Link
                  key={action.label}
                  to={action.path}
                  onClick={onClose}
                  className="surface-tile focus-ring group text-center"
                >
                  <span className="mx-auto grid h-11 w-11 place-items-center rounded-2xl bg-app-primary/12 text-sm font-black text-app-primary transition group-hover:scale-105">
                    {action.icon}
                  </span>
                  <span className="mt-3 block text-sm font-semibold text-app-text">{action.label}</span>
                </Link>
              ))}
            </div>
            <Button type="button" variant="secondary" className="mt-5 w-full" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}
