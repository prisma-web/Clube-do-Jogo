"use client";

import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { HorizontalScroller } from "./horizontal-scroller";
import { tabIds, useTabBar } from "./tab-swipe";
import { nextTabIndex } from "./tab-swipe-gesture";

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

export function ChipTabs<T extends string>({
  id,
  label,
  value,
  onChange,
  options,
  className,
}: {
  id: string;
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<{ value: T; label: React.ReactNode }>;
  className?: string;
}) {
  const bar = useTabBar<T>({ tabs: options.map((option) => option.value), value, onChange, group: id });
  const row = useRef<HTMLDivElement>(null);
  const shown = useRef(value);
  useEffect(() => {
    if (shown.current === value) return;
    shown.current = value;
    const chip = row.current?.querySelector('[aria-selected="true"]');
    const scroller = row.current?.parentElement;
    if (!chip || !scroller) return;
    const from = scroller.getBoundingClientRect();
    const to = chip.getBoundingClientRect();
    scroller.scrollBy({
      left: to.left + to.width / 2 - (from.left + from.width / 2),
      behavior: prefersReducedMotion() ? "instant" : "smooth",
    });
  }, [value]);
  return (
    <div ref={bar} className="min-w-0">
      <HorizontalScroller
        arrowSize="sm"
        fade={24}
        className={cn("-mx-4 [--hs-arrow-inset:0px] sm:mx-0", className)}
        scrollerClassName="px-4 sm:px-0"
      >
        <div
          ref={row}
          role="tablist"
          aria-label={label}
          className="flex w-max gap-2 py-1"
          onKeyDown={(event) => {
            const chips = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
            const target = nextTabIndex(event.key, chips.indexOf(document.activeElement as HTMLButtonElement), chips.length);
            if (target === null) return;
            event.preventDefault();
            chips[target]?.focus();
          }}
        >
          {options.map((option) => {
            const ids = tabIds(id, option.value);
            const selected = option.value === value;
            return (
              <Chip
                key={option.value}
                role="tab"
                id={ids.tab}
                aria-controls={ids.panel}
                tabIndex={selected ? 0 : -1}
                selected={selected}
                onClick={() => onChange(option.value)}
              >
                {option.label}
              </Chip>
            );
          })}
        </div>
      </HorizontalScroller>
    </div>
  );
}
