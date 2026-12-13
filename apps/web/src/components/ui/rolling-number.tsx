"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { initialRoll, rememberRoll, rollDirection, rollSlots, rollState, type RollState } from "@clube-do-jogo/domain";
import { cn } from "@/lib/utils";

export function RollingNumber({
  value,
  id,
  format = String,
  className,
}: {
  value: number;
  id?: string | number;
  format?: (value: number) => string;
  className?: string;
}) {
  const [state, setState] = useState<RollState>(() => initialRoll(id, value));
  const next = rollState(state, id, value);
  if (next !== state) setState(next);
  useEffect(() => rememberRoll(id, value), [id, value]);
  const text = format(value);
  if (next.from === null) return <span className={cn("tabular", className)}>{text}</span>;
  const direction = rollDirection(next.from, value);
  return (
    <span className={cn("tabular", className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden className="roll">
        {rollSlots(format(next.from), text, direction).map((slot) => {
          const items = direction === "up" ? slot.strip : [...slot.strip].reverse();
          return (
            <span key={`${next.run}:${slot.key}`} className="roll-column">
              <span className="roll-strip" data-direction={direction} style={{ "--roll-steps": items.length - 1 } as CSSProperties}>
                {items.map((item, index) => (
                  <span key={index} data-digit={item} />
                ))}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}
