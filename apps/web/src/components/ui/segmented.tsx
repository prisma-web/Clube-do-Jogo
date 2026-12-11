"use client";

import type { Ref } from "react";
import { SlidingIndicator } from "./indicator";
import { nextTabIndex } from "./tab-swipe-gesture";
import { tabGroupOf, tabIds, useTabBar, useTabPosition } from "./tab-swipe";
import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  ariaLabel?: string;
}

interface SegmentedProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: readonly SegmentedOption<T>[];
  label: string;
  className?: string;
  size?: "sm" | "md";
  ready?: boolean;
}

function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
  size = "md",
  ready = true,
  tabs,
}: SegmentedProps<T> & { tabs?: { id: string; ref: Ref<HTMLDivElement>; position: number | null } }) {
  const selectedAttr = tabs ? "aria-selected" : "aria-checked";
  return (
    <div
      ref={tabs?.ref}
      role={tabs ? "tablist" : "radiogroup"}
      aria-label={label}
      className={cn("relative inline-flex rounded-button bg-fill-3 p-0.5", className)}
      onKeyDown={(event) => {
        const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("[data-value]")];
        const current = tabs ? buttons.indexOf(document.activeElement as HTMLButtonElement) : -1;
        const index = current >= 0 ? current : options.findIndex((option) => option.value === value);
        const target = nextTabIndex(event.key, index, options.length);
        if (target === null || (!tabs && (event.key === "Home" || event.key === "End"))) return;
        event.preventDefault();
        if (!tabs) onChange(options[target].value);
        buttons[target]?.focus();
      }}
    >
      <SlidingIndicator
        watch={ready ? value : null}
        find={(root) => root.querySelector(`[${selectedAttr}="true"]`)}
        position={tabs?.position ?? null}
        findAt={(root, index) => root.querySelectorAll<HTMLElement>("[data-value]")[index] ?? null}
        className="rounded-[max(0px,calc(var(--r-button)-2px))] bg-[light-dark(#fff,var(--fill))] shadow-[0_3px_8px_rgb(0_0_0/0.12),0_1px_1px_rgb(0_0_0/0.04)]"
      />
      {options.map((option) => {
        const selected = ready && option.value === value;
        const ids = tabs && tabIds(tabs.id, option.value);
        return (
          <button
            key={option.value}
            type="button"
            role={tabs ? "tab" : "radio"}
            id={ids ? ids.tab : undefined}
            aria-controls={ids?.panel}
            {...{ [selectedAttr]: selected }}
            aria-label={option.ariaLabel}
            data-value={option.value}
            tabIndex={option.value === value ? 0 : -1}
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

export function Segmented<T extends string>(props: SegmentedProps<T>) {
  return <SegmentedControl {...props} />;
}

export function TabBar<T extends string>({
  id,
  group,
  enabled,
  ...props
}: SegmentedProps<T> & { id: string; group?: string; enabled?: boolean }) {
  const tabs = props.options.map((option) => option.value);
  const ref = useTabBar<T>({ tabs, value: props.value, onChange: props.onChange, group, enabled });
  const position = useTabPosition(tabGroupOf({ group, tabs }));
  return <SegmentedControl {...props} tabs={{ id, ref, position }} />;
}
