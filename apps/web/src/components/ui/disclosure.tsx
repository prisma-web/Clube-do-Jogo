"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { prefersReducedMotion } from "@/lib/reduced-motion";
import { cn } from "@/lib/utils";

type Phase = "resting" | "opening" | "closing" | "closed";

export function Disclosure({
  summary,
  meta,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  className,
  triggerClassName,
  contentClassName,
  chevronClassName,
  children,
}: {
  summary: React.ReactNode;
  meta?: React.ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  triggerClassName?: string;
  contentClassName?: string;
  chevronClassName?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  const [inner, setInner] = useState(defaultOpen);
  const open = openProp ?? inner;
  const toggle = () => {
    if (openProp === undefined) setInner(!open);
    onOpenChange?.(!open);
  };
  const [phase, setPhase] = useState<Phase>(open ? "resting" : "closed");
  const showing = phase === "resting" || phase === "opening";
  if (open !== showing) {
    const still = prefersReducedMotion();
    if (open) setPhase(still ? "resting" : "opening");
    else if (phase !== "closing") setPhase(still ? "closed" : "closing");
  }
  return (
    <div className={className}>
      <button
        type="button"
        id={`${id}-trigger`}
        aria-expanded={open}
        aria-controls={`${id}-content`}
        onClick={toggle}
        className={cn("flex w-full items-center gap-3 text-left", triggerClassName)}
      >
        <span className="min-w-0 flex-1 whitespace-normal">{summary}</span>
        {meta !== undefined && <span className="shrink-0 text-subhead text-label-2">{meta}</span>}
        <span aria-hidden data-open={open} className={cn("ui-disclosure-chevron grid shrink-0 place-items-center text-label-3", chevronClassName)}>
          <ChevronDown className="size-[1.15em]" />
        </span>
      </button>
      {phase !== "closed" && (
        <div
          id={`${id}-content`}
          role="region"
          aria-labelledby={`${id}-trigger`}
          data-phase={phase}
          className="ui-disclosure"
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget && phase === "closing") setPhase("closed");
          }}
        >
          <div className={contentClassName}>{children}</div>
        </div>
      )}
    </div>
  );
}
