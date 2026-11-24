"use client";

import { forwardRef, useId } from "react";
import { AlertCircle, CheckCircle2, ChevronsUpDown, Info, Minus, Plus, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

/** Seletor nativo com a aparência dos campos (fill, 44 pt). Em linhas de lista use `RowSelect`. */
export const Select = forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: React.ReactNode; containerClassName?: string }
>(function Select({ label, hint, className, containerClassName, id, children, ...props }, ref) {
  const autoId = useId();
  const selectId = id || autoId;
  return (
    <div className={cn("min-w-0", containerClassName)}>
      <label htmlFor={selectId} className="mb-1.5 block px-4 text-footnote font-medium text-label-2">
        {label}
      </label>
      <div className="relative">
        <select
          ref={ref}
          id={selectId}
          className={cn(
            "h-11 w-full appearance-none rounded-field bg-fill-3 pl-4 pr-10 text-body text-label outline-none transition-shadow focus-visible:shadow-[0_0_0_2px_var(--accent)] disabled:opacity-50",
            className,
          )}
          {...props}
        >
          {children}
        </select>
        <ChevronsUpDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-label-3" />
      </div>
      {hint && <p className="mt-1.5 px-4 text-footnote text-label-3">{hint}</p>}
    </div>
  );
});

/** Seletor compacto para o lado direito de uma `ListRow` (valor em rótulo secundário + setas). */
export function RowSelect({
  label,
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return (
    <span className="relative inline-flex max-w-[55vw] items-center sm:max-w-64">
      <select
        aria-label={label}
        className={cn(
          "h-11 min-w-0 max-w-full appearance-none truncate rounded-control bg-transparent pl-2 pr-6 text-right text-body text-label-2 outline-none focus-visible:shadow-[0_0_0_2px_var(--accent)] disabled:opacity-50",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronsUpDown aria-hidden className="pointer-events-none absolute right-0.5 size-4 text-label-3" />
    </span>
  );
}

/** Área de texto com rótulo persistente e contador opcional. */
export const TextArea = forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: React.ReactNode; containerClassName?: string }
>(function TextArea({ label, hint, className, containerClassName, id, ...props }, ref) {
  const autoId = useId();
  const areaId = id || autoId;
  return (
    <div className={cn("min-w-0", containerClassName)}>
      <label htmlFor={areaId} className="mb-1.5 block px-4 text-footnote font-medium text-label-2">
        {label}
      </label>
      <textarea
        ref={ref}
        id={areaId}
        aria-describedby={hint ? `${areaId}-hint` : undefined}
        className={cn(
          "block min-h-28 w-full resize-y rounded-[min(var(--r-field),1.25rem)] bg-fill-3 px-4 py-2.5 text-body text-label outline-none transition-shadow placeholder:text-label-3 focus-visible:shadow-[0_0_0_2px_var(--accent)]",
          className,
        )}
        {...props}
      />
      {hint && (
        <p id={`${areaId}-hint`} className="mt-1.5 px-4 text-footnote text-label-3">
          {hint}
        </p>
      )}
    </div>
  );
});

/** Stepper iOS (− valor +) para números pequenos dentro de uma linha de lista. */
export function Stepper({
  value,
  onChange,
  min,
  max,
  label,
  disabled,
  suffix,
}: {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  /** Nome do valor para leitores de tela (ex.: "Jogos por pessoa"). */
  label: string;
  disabled?: boolean;
  suffix?: string;
}) {
  const clamp = (next: number) => Math.min(max, Math.max(min, next));
  const button =
    "grid h-8 w-11 place-items-center text-label transition-colors hover:bg-fill-3 active:bg-fill-2 disabled:pointer-events-none disabled:text-label-4";
  return (
    <span role="group" aria-label={label} className="inline-flex items-center gap-3">
      <output className="tabular min-w-8 text-right text-body text-label-2">
        {value}
        {suffix}
      </output>
      <span className={cn("inline-flex overflow-hidden rounded-button bg-fill-3", disabled && "opacity-50")}>
        <button
          type="button"
          className={cn("hit", button)}
          aria-label={`Diminuir ${label.toLowerCase()}`}
          disabled={disabled || value <= min}
          onClick={() => onChange(clamp(value - 1))}
        >
          <Minus aria-hidden className="size-4" />
        </button>
        <span aria-hidden className="my-1.5 w-px bg-separator" />
        <button
          type="button"
          className={cn("hit", button)}
          aria-label={`Aumentar ${label.toLowerCase()}`}
          disabled={disabled || value >= max}
          onClick={() => onChange(clamp(value + 1))}
        >
          <Plus aria-hidden className="size-4" />
        </button>
      </span>
    </span>
  );
}

/** Número digitável para o lado direito de uma `ListRow` (faixas largas, onde o stepper seria lento). */
export function RowNumber({
  value,
  onChange,
  min,
  max,
  label,
  suffix,
  disabled,
}: {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  label: string;
  suffix?: string;
  disabled?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-2 text-body text-label-2">
      <input
        type="number"
        inputMode="numeric"
        aria-label={label}
        min={min}
        max={max}
        required
        disabled={disabled}
        value={Number.isFinite(value) ? value : ""}
        onChange={(event) => onChange(event.target.valueAsNumber)}
        onBlur={() => onChange(Math.min(max, Math.max(min, Math.round(Number.isFinite(value) ? value : min))))}
        className="tabular h-9 w-16 rounded-field bg-fill-3 px-2 text-right text-body text-label outline-none transition-shadow [appearance:textfield] focus-visible:shadow-[0_0_0_2px_var(--accent)] disabled:opacity-50 [&::-webkit-inner-spin-button]:appearance-none"
      />
      {suffix}
    </span>
  );
}

const noticeTones = {
  info: { Icon: Info, color: "var(--blue)" },
  success: { Icon: CheckCircle2, color: "var(--green)" },
  warning: { Icon: TriangleAlert, color: "var(--orange)" },
  error: { Icon: AlertCircle, color: "var(--red)" },
} as const;

/**
 * Aviso em linha (não some sozinho): o ícone carrega a cor do estado e o texto fica em rótulo normal, então o
 * contraste é AA em qualquer tema. Erros usam `role="alert"`; o resto, `role="status"`.
 */
export function Notice({
  tone = "info",
  title,
  children,
  action,
  className,
}: {
  tone?: keyof typeof noticeTones;
  title?: React.ReactNode;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  const { Icon, color } = noticeTones[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      style={{ "--notice": color } as React.CSSProperties}
      className={cn(
        "flex items-start gap-3 rounded-card bg-[color-mix(in_srgb,var(--notice)_12%,var(--bg-2))] px-4 py-3 text-subhead text-label shadow-[inset_0_0_0_0.5px_color-mix(in_srgb,var(--notice)_32%,transparent)]",
        className,
      )}
    >
      <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-[color-mix(in_srgb,var(--notice)_70%,var(--label))]" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cn("text-label-2", title && "mt-0.5")}>{children}</div>}
      </div>
      {action}
    </div>
  );
}
