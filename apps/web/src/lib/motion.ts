import type { Transition } from "motion/react";

export const easeOutExpo = [0.16, 1, 0.3, 1] as const;
export const easeOutSoft = [0.22, 1, 0.36, 1] as const;
export const easeSheet = [0.32, 0.72, 0, 1] as const;

export const motionTokens = {
  open: { type: "tween", duration: 0.24, ease: easeOutExpo },
  fade: { type: "tween", duration: 0.2, ease: "easeOut" },
  disclose: { type: "tween", duration: 0.3, ease: easeOutExpo },
  discloseOut: { type: "tween", duration: 0.2, ease: easeOutSoft },
  zoom: { type: "tween", duration: 0.34, ease: easeSheet },
  zoomOut: { type: "tween", duration: 0.3, ease: easeOutSoft },
  release: { type: "spring", visualDuration: 0.32, bounce: 0 },
} satisfies Record<string, Transition>;

export const indicatorLead: Transition = { type: "tween", duration: 0.24, ease: easeOutExpo };
export const indicatorTrail: Transition = { type: "tween", duration: 0.34, ease: easeOutExpo };

export function prefersReducedMotion() {
  if (typeof window === "undefined") return false;
  return (
    document.documentElement.dataset.reduceMotion === "true" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
