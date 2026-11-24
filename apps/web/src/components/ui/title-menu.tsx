"use client";

import { forwardRef } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Título com seta (iOS "title menu"): o nome do contexto atual que, tocado, abre a lista de opções — aqui, a
 * sheet de clubes. Use dentro do cabeçalho da tela; `large` é o título grande do topo da página.
 */
export const TitleMenu = forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    title: string;
    /** Linha menor acima do título (ex.: "Clube"). */
    eyebrow?: React.ReactNode;
    leading?: React.ReactNode;
    badge?: React.ReactNode;
    large?: boolean;
  }
>(function TitleMenu({ title, eyebrow, leading, badge, large, className, ...props }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      aria-haspopup="dialog"
      className={cn(
        "group -mx-2 flex min-h-11 min-w-0 max-w-full items-center gap-2 rounded-control px-2 text-left transition-colors hover:bg-fill-4",
        className,
      )}
      {...props}
    >
      {leading}
      <span className="min-w-0">
        {eyebrow && <span className="block text-caption font-medium text-label-2">{eyebrow}</span>}
        <span
          className={cn(
            "font-display flex min-w-0 items-center gap-1 text-label",
            large ? "text-large-title" : "text-headline",
          )}
        >
          <span className="truncate">{title}</span>
          <ChevronDown
            aria-hidden
            className={cn(
              "shrink-0 text-accent-text transition-transform duration-200 group-aria-expanded:rotate-180",
              large ? "size-6" : "size-4",
            )}
            strokeWidth={2.6}
          />
        </span>
      </span>
      {badge}
    </button>
  );
});
