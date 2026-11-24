"use client";

import { cn } from "@/lib/utils";

/**
 * Chip de filtro (cápsula). Selecionado: acento suave + texto de acento; o estado também vai em `aria-pressed`
 * (ou `aria-checked` quando o grupo é exclusivo: passe `role="radio"`).
 */
export function Chip({
  selected,
  className,
  children,
  role,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean }) {
  return (
    <button
      type="button"
      role={role}
      {...(role === "radio" ? { "aria-checked": Boolean(selected) } : { "aria-pressed": Boolean(selected) })}
      className={cn(
        "hit inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-button px-3.5 text-subhead transition-colors duration-150 press:scale-[0.96] disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4 [&_svg]:shrink-0",
        selected ? "bg-accent-soft font-semibold text-accent-text" : "bg-fill-3 text-label-2 hover:bg-fill-2 hover:text-label",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/** Fila de chips que rola na horizontal e sangra até a borda da tela no celular. */
export function ChipRow({
  label,
  exclusive,
  className,
  children,
}: {
  /** Nome do grupo para leitores de tela. */
  label: string;
  /** Uma só opção por vez (grupo de rádio). */
  exclusive?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("no-scrollbar -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0", className)}>
      <div role={exclusive ? "radiogroup" : "group"} aria-label={label} className="flex w-max gap-2 py-1">
        {children}
      </div>
    </div>
  );
}
