"use client";

import { cn } from "@/lib/utils";
import { HorizontalScroller } from "./horizontal-scroller";

const selectedAttribute: Record<string, string> = { radio: "aria-checked", tab: "aria-selected" };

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
      {...{ [selectedAttribute[role ?? ""] ?? "aria-pressed"]: Boolean(selected) }}
      className={cn(
        "hit inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-button px-3.5 text-subhead transition-colors duration-150 press:scale-[0.96] disabled:pointer-events-none disabled:opacity-70 [&_svg]:size-4 [&_svg]:shrink-0",
        selected ? "bg-accent-soft font-semibold text-accent-text" : "bg-fill-3 text-label-2 hover:bg-fill-2 hover:text-label",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function ChipRow({
  label,
  exclusive,
  className,
  children,
}: {
  label: string;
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
