"use client";

import { forwardRef } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Campo de busca iOS: lupa à esquerda, fundo em fill, botão de limpar quando há texto. O anel de foco é desenhado por
 * dentro (como no `TextField`): dentro de uma área que rola (uma sheet) um anel por fora era cortado.
 */
export const SearchField = forwardRef<
  HTMLInputElement,
  Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> & {
    value: string;
    onValueChange: (value: string) => void;
    /** Rótulo acessível (o placeholder não basta). */
    label: string;
    containerClassName?: string;
  }
>(function SearchField({ value, onValueChange, label, className, containerClassName, ...props }, ref) {
  return (
    <div className={cn("relative min-w-0", containerClassName)}>
      <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-[1.125rem] -translate-y-1/2 text-label-3" />
      <input
        ref={ref}
        type="search"
        enterKeyHint="search"
        aria-label={label}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        className={cn(
          "h-11 w-full appearance-none rounded-field bg-fill-3 pl-10 text-body text-label outline-none transition-shadow placeholder:text-label-3 focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] [&::-webkit-search-cancel-button]:hidden",
          // The clear button's room is kept only when there is something to clear: an empty field gives the
          // placeholder the whole width (on a 360 px phone it was cut a word short).
          value ? "pr-10" : "pr-3",
          className,
        )}
        {...props}
      />
      {value && (
        <button
          type="button"
          aria-label="Limpar busca"
          onClick={() => onValueChange("")}
          className="hit absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-label-3 transition-colors hover:text-label"
        >
          <span className="grid size-[1.125rem] place-items-center rounded-full bg-label-3 text-[var(--bg)]">
            <X aria-hidden className="size-3" strokeWidth={3} />
          </span>
        </button>
      )}
    </div>
  );
});
