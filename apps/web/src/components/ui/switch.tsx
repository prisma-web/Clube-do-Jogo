"use client";

import { cn } from "@/lib/utils";

/** Switch iOS (51×31): trilho verde do sistema quando ligado, polegar branco que pousa com mola. */
export function Switch({
  checked,
  onCheckedChange,
  label,
  disabled,
  className,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** Rótulo acessível (a linha de lista ao lado costuma ter o texto visível). */
  label: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "hit relative inline-flex h-[31px] w-[51px] shrink-0 rounded-button p-0.5 transition-colors duration-200 disabled:opacity-40",
        checked ? "bg-sys-green" : "bg-fill",
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          "block size-[27px] rounded-[max(0px,calc(var(--r-button)-2px))] bg-white shadow-[0_3px_8px_rgb(0_0_0/0.15),0_3px_1px_rgb(0_0_0/0.06)]",
          "transition-transform [transition-duration:var(--spring-snappy-fast-dur)] [transition-timing-function:var(--spring-snappy-fast)]",
          checked && "translate-x-5",
        )}
      />
    </button>
  );
}
