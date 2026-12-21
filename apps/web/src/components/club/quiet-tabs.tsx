"use client";

import { SlidingIndicator } from "@/components/ui/indicator";
import type { SegmentedOption } from "@/components/ui/segmented";
import { tabIds } from "@/components/ui/tab-swipe";
import { nextTabIndex } from "@/components/ui/tab-swipe-gesture";
import { cn } from "@/lib/utils";

export function QuietTabs<T extends string>({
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
  options: readonly SegmentedOption<T>[];
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn("relative inline-flex max-w-full gap-1", className)}
      onKeyDown={(event) => {
        const target = nextTabIndex(event.key, options.findIndex((option) => option.value === value), options.length);
        if (target === null) return;
        event.preventDefault();
        onChange(options[target].value);
        event.currentTarget.querySelectorAll<HTMLButtonElement>("[role='tab']")[target]?.focus();
      }}
    >
      <SlidingIndicator
        watch={value}
        find={(root) => root.querySelector("[aria-selected='true']")}
        className="rounded-button bg-fill-3"
      />
      {options.map((option) => {
        const selected = option.value === value;
        const ids = tabIds(id, option.value);
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            id={ids.tab}
            aria-controls={ids.panel}
            aria-selected={selected}
            data-value={option.value}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={cn(
              "relative z-10 h-[38px] whitespace-nowrap rounded-button px-4 text-body font-medium transition-colors duration-150",
              selected ? "text-label" : "text-label-2 hover:bg-fill-4 hover:text-label",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
