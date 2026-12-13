"use client";

import { cubicBezier } from "motion";
import { useLayoutEffect, useRef } from "react";
import { easeOutExpo, prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}

function boxWithin(el: HTMLElement, root: HTMLElement): Box {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = el;
  while (node && node !== root) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  if (node !== root) {
    const r = root.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    x = b.left - r.left - root.clientLeft;
    y = b.top - r.top - root.clientTop;
  }
  return { l: x, t: y, r: x + el.offsetWidth, b: y + el.offsetHeight };
}

const LEAD_MS = 240;
const TRAIL_MS = 340;
const FRAMES = 20;
const ease = cubicBezier(...easeOutExpo);

type Path = (ms: number) => Box;

function stretch(from: Box, to: Box): Path {
  const edge = (a: number, b: number, leads: boolean, ms: number) => a + (b - a) * ease(Math.min(1, ms / (leads ? LEAD_MS : TRAIL_MS)));
  const dx = to.l - from.l || to.r - from.r;
  const dy = to.t - from.t || to.b - from.b;
  return (ms) => ({
    l: edge(from.l, to.l, dx < 0, ms),
    r: edge(from.r, to.r, dx > 0, ms),
    t: edge(from.t, to.t, dy < 0, ms),
    b: edge(from.b, to.b, dy > 0, ms),
  });
}

function fit(shown: Box, box: Box) {
  const ratio = (a: number, b: number) => (b > 0 ? a / b : 1);
  const scale = `${ratio(shown.r - shown.l, box.r - box.l)}, ${ratio(shown.b - shown.t, box.b - box.t)}`;
  return `translate(${shown.l - box.l}px, ${shown.t - box.t}px) scale(${scale})`;
}

export function SlidingIndicator({
  find,
  watch,
  className,
  instant = false,
}: {
  find: (root: HTMLElement) => HTMLElement | null;
  watch: unknown;
  className?: string;
  instant?: boolean;
}) {
  const self = useRef<HTMLSpanElement>(null);
  const target = useRef<Box | null>(null);
  const run = useRef<{ animation: Animation; path: Path } | null>(null);
  const findRef = useRef(find);
  useLayoutEffect(() => {
    findRef.current = find;
  });

  useLayoutEffect(() => {
    const span = self.current;
    const root = span?.parentElement;
    if (!span || !root) return;
    const place = (move: boolean) => {
      const el = findRef.current(root);
      const moving = run.current;
      const from = moving ? moving.path(Number(moving.animation.currentTime ?? 0)) : target.current;
      moving?.animation.cancel();
      run.current = null;
      if (!el) {
        target.current = null;
        span.style.visibility = "hidden";
        return;
      }
      const box = boxWithin(el, root);
      target.current = box;
      Object.assign(span.style, {
        left: `${box.l}px`,
        top: `${box.t}px`,
        width: `${box.r - box.l}px`,
        height: `${box.b - box.t}px`,
        visibility: "visible",
      });
      if (!from || !move || prefersReducedMotion()) return;
      const path = stretch(from, box);
      const frames = Array.from({ length: FRAMES + 1 }, (_, i) => ({ transform: fit(path((i / FRAMES) * TRAIL_MS), box) }));
      const animation = span.animate(frames, { duration: TRAIL_MS });
      run.current = { animation, path };
      animation.onfinish = () => {
        if (run.current?.animation === animation) run.current = null;
      };
    };
    const observer = new ResizeObserver(() => {
      const el = findRef.current(root);
      const known = target.current;
      if (!el || !known) return place(false);
      const box = boxWithin(el, root);
      if (box.l !== known.l || box.t !== known.t || box.r !== known.r || box.b !== known.b) place(false);
    });
    place(!instant);
    observer.observe(root);
    return () => observer.disconnect();
  }, [watch, instant]);

  return (
    <span
      ref={self}
      aria-hidden
      className={cn("pointer-events-none absolute left-0 top-0 origin-top-left", className)}
      style={{ visibility: "hidden" }}
    />
  );
}
