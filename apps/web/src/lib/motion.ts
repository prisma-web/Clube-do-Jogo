import type { Transition } from "motion/react";

const spring = (duration: number, bounce: number): Transition => ({
  type: "spring",
  visualDuration: duration / 1.2,
  bounce,
});

export const motionTokens = {
  default: spring(0.55, 0),
  smooth: spring(0.5, 0),
  snappy: spring(0.5, 0.15),
  bouncy: spring(0.5, 0.3),
  fast: spring(0.35, 0),
  disclose: { type: "tween", duration: 0.3, ease: [0.16, 1, 0.3, 1] },
  discloseOut: { type: "tween", duration: 0.2, ease: [0.22, 1, 0.36, 1] },
  quick: spring(0.25, 0),
  snappyFast: spring(0.3, 0.05),
} satisfies Record<string, Transition>;

export const indicatorLead: Transition = { type: "spring", visualDuration: 0.28, bounce: 0 };
export const indicatorTrail: Transition = { type: "spring", visualDuration: 0.34, bounce: 0 };

export function prefersReducedMotion() {
  if (typeof window === "undefined") return false;
  return (
    document.documentElement.dataset.reduceMotion === "true" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
