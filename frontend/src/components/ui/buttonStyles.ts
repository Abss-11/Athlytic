export type ButtonVariant = "primary" | "secondary" | "ghost";

const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-app-primary text-white shadow-lift hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0",
  secondary:
    "bg-app-accent text-slate-950 shadow-lift hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0",
  ghost:
    "bg-app-surface/58 text-app-text ring-1 ring-inset ring-app-border hover:-translate-y-0.5 hover:bg-app-surface-strong active:translate-y-0",
};

export function buttonClassName(variant: ButtonVariant = "primary", className = "") {
  return `focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold transition duration-200 disabled:cursor-not-allowed disabled:translate-y-0 disabled:opacity-60 ${variants[variant]} ${className}`;
}
