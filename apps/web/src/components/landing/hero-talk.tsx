"use client";

import { useEffect, useState } from "react";
import { nextTalk } from "@/lib/landing";
import { prefersReducedMotion } from "@/lib/reduced-motion";
import { talks, type TalkLine } from "./landing-data";

const CYCLE_MS = 10_800;
const DELAYS = [0, 1.2, 2.6, 4, 5.4];
const GROUPS = [
  { side: "left", top: 64, lines: [0, 1] },
  { side: "right", top: 214, lines: [2] },
  { side: "right", top: 470, lines: [3] },
  { side: "left", top: 540, lines: [4] },
] as const;

function Say({ line, index }: { line: TalkLine; index: number }) {
  return (
    <span className="lp-say" style={{ animationDelay: `${DELAYS[index]}s` }}>
      <i style={{ background: line.color }} />
      {line.text}
    </span>
  );
}

export function HeroTalk() {
  const [turn, setTurn] = useState({ talk: 0, tick: 0 });

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const timer = window.setInterval(() => {
      setTurn((current) => ({ talk: nextTalk(current.talk, talks.length), tick: current.tick + 1 }));
    }, CYCLE_MS);
    return () => window.clearInterval(timer);
  }, []);

  const lines = talks[turn.talk];
  return (
    <div key={turn.tick} className="lp-wide" data-talk={turn.talk}>
      {GROUPS.map((group) => {
        const shown = group.lines.filter((index) => lines[index]);
        return shown.length ? (
          <div key={group.top} className="lp-talk-group" data-side={group.side} style={{ top: group.top }}>
            {shown.map((index) => (
              <Say key={index} line={lines[index]} index={index} />
            ))}
          </div>
        ) : null;
      })}
    </div>
  );
}
