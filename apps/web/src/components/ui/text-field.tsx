"use client";

import { forwardRef, useId } from "react";
import { cn } from "@/lib/utils";

type TextFieldProps = React.InputHTMLAttributes<HTMLInputElement> & {
  /** Rótulo persistente acima do campo (nunca só placeholder). */
  label: string;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  /** Ícone ou botão dentro do campo, à direita. */
  trailing?: React.ReactNode;
  containerClassName?: string;
};

/** Campo de texto: fundo em fill, 44 pt de altura, rótulo persistente, dica e erro com `aria-describedby`. */
export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, hint, error, trailing, className, containerClassName, id, ...props },
  ref,
) {
  const autoId = useId();
  const inputId = id || autoId;
  const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined;
  return (
    <div className={cn("min-w-0", containerClassName)}>
      <label htmlFor={inputId} className="mb-1.5 block px-4 text-footnote font-medium text-label-2">
        {label}
      </label>
      <div className="relative">
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            "h-11 w-full rounded-field bg-fill-3 px-4 text-body text-label outline-none transition-shadow placeholder:text-label-3",
            "focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] aria-invalid:shadow-[inset_0_0_0_1.5px_var(--red)]",
            trailing && "pr-11",
            className,
          )}
          {...props}
        />
        {trailing && <span className="absolute inset-y-0 right-1 flex items-center">{trailing}</span>}
      </div>
      {error ? (
        <p id={`${inputId}-error`} className="mt-1.5 px-4 text-footnote text-sys-red">
          {error}
        </p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className="mt-1.5 px-4 text-footnote text-label-3">
          {hint}
        </p>
      ) : null}
    </div>
  );
});
