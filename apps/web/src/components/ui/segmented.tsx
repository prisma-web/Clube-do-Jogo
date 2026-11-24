"use client";

import { SlidingIndicator } from "./indicator";
import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  /** Rótulo acessível quando `label` é só um ícone. */
  ariaLabel?: string;
}

/** Controle segmentado iOS: trilho cinza, pílula que desliza até a opção escolhida. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
  size = "md",
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly SegmentedOption<T>[];
  /** Nome do grupo para leitores de tela. */
  label: string;
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("relative inline-flex rounded-button bg-fill-3 p-0.5", className)}
      onKeyDown={(event) => {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        const index = options.findIndex((option) => option.value === value);
        const next = options[(index + (event.key === "ArrowRight" ? 1 : -1) + options.length) % options.length];
        onChange(next.value);
        event.preventDefault();
        (event.currentTarget.querySelector(`[data-value="${next.value}"]`) as HTMLElement | null)?.focus();
      }}
    >
      <SlidingIndicator
        watch={value}
        find={(root) => root.querySelector('[aria-checked="true"]')}
        className="rounded-[max(0px,calc(var(--r-button)-2px))] bg-[light-dark(#fff,var(--fill))] shadow-[0_3px_8px_rgb(0_0_0/0.12),0_1px_1px_rgb(0_0_0/0.04)]"
      />
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={option.ariaLabel}
            data-value={option.value}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={cn(
              "relative z-10 flex min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[max(0px,calc(var(--r-button)-2px))] px-3.5 transition-colors duration-150",
              size === "sm" ? "hit h-7 text-footnote" : "h-9 text-subhead coarse:h-10",
              selected ? "font-semibold text-label" : "text-label-2 hover:text-label",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
