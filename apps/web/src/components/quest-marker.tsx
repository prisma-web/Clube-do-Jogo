"use client";

import { useEffect, useRef } from "react";
import { QUEST_HOP, unreadIncreased } from "@clube-do-jogo/domain";
import { prefersReducedMotion } from "@/lib/reduced-motion";
import { cn } from "@/lib/utils";

export function QuestMarker({ count, className }: { count: number | null; className?: string }) {
  const seen = useRef(count);
  const marker = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const previous = seen.current;
    seen.current = count;
    if (!unreadIncreased(previous, count) || prefersReducedMotion()) return;
    marker.current?.animate(
      [{ translate: "0 0" }, { translate: `0 -${QUEST_HOP.height}px`, offset: QUEST_HOP.upMs / (QUEST_HOP.upMs + QUEST_HOP.downMs) }, { translate: "0 0" }],
      { duration: QUEST_HOP.upMs + QUEST_HOP.downMs, easing: "ease-out" },
    );
  }, [count]);

  if (!count) return null;
  return (
    <span ref={marker} aria-hidden className={cn("grid size-[18px] place-items-center rounded-full bg-sys-red-solid text-caption2 font-bold text-white", className)}>
      !
    </span>
  );
}
