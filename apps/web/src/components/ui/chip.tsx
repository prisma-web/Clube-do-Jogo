"use client";

import { cn } from "@/lib/utils";
import { HorizontalScroller } from "./horizontal-scroller";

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

/**
 * Fila de chips que rola na horizontal (`HorizontalScroller`) e sangra até a borda da tela no celular: no toque só
 * o gesto, com mouse aparecem as setas.
 */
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
    <HorizontalScroller
      arrowSize="sm"
      fade={24}
      className={cn("-mx-4 [--hs-arrow-inset:0px] sm:mx-0", className)}
      scrollerClassName="px-4 sm:px-0"
    >
      <div role={exclusive ? "radiogroup" : "group"} aria-label={label} className="flex w-max gap-2 py-1">
        {children}
      </div>
    </HorizontalScroller>
  );
}
