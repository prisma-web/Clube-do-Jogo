"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import type { FilterOption } from "@clube-do-jogo/domain/catalog-taxonomy";
import { cn } from "@/lib/utils";

const FIRST = 6;

export function FilterColumn({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <aside aria-label={label} className="space-y-7">
      {children}
    </aside>
  );
}

export function FilterGroup({
  label,
  more,
  value,
  options,
  onChange,
}: {
  label: string;
  more: string;
  value: string;
  options: readonly FilterOption[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const shown = open ? options : options.filter((option, index) => index < FIRST || option.value === value);
  return (
    <section role="group" aria-label={label}>
      <h2 className="mb-1.5 text-subhead font-semibold text-label">{label}</h2>
      <div className={cn("-mx-2", open && options.length > 14 && "max-h-80 overflow-y-auto overscroll-contain")}>
        {shown.map((option) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(selected ? "" : option.value)}
              className={cn(
                "flex min-h-8 w-full items-center gap-2 rounded-control px-2 py-1 text-left text-subhead transition-colors hover:bg-fill-4 hover:text-label",
                selected ? "bg-fill-3 font-semibold text-label" : "text-label-2",
              )}
            >
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {selected && <Check aria-hidden className="size-4 shrink-0" />}
            </button>
          );
        })}
      </div>
      {options.length > FIRST + 1 && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="mt-1 min-h-8 rounded-button text-footnote font-medium text-label-2 transition-colors hover:text-label"
        >
          {open ? "Mostrar menos" : more}
        </button>
      )}
    </section>
  );
}
