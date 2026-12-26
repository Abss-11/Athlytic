import { forwardRef } from "react";
import type { InputHTMLAttributes } from "react";

const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className = "", ...props },
  ref
) {
  return (
    <input
      {...props}
      ref={ref}
      className={`focus-ring w-full rounded-[1.1rem] border border-app-border bg-app-surface/82 min-w-0 px-4 py-3 text-base sm:text-sm text-app-text outline-none transition placeholder:text-app-text-soft hover:border-app-primary/35 focus:border-app-primary ${className}`}
    />
  );
});

export default Input;
