import type { Transition } from "motion/react";
import { MOTION_EASINGS, MOTION_SPRINGS, MOTION_TIMINGS, type MotionSpringName, type MotionTimingName } from "@clube-do-jogo/domain";

export const easeOutExpo = MOTION_EASINGS.outExpo;
export const easeOutSoft = MOTION_EASINGS.outSoft;
export const easeSheet = MOTION_EASINGS.sheet;

function tween(name: MotionTimingName) {
  const { duration, easing } = MOTION_TIMINGS[name];
  const [x1, y1, x2, y2] = MOTION_EASINGS[easing];
  return { type: "tween", duration: duration / 1000, ease: [x1, y1, x2, y2] } satisfies Transition;
}

function spring(name: MotionSpringName) {
  const { duration, dampingRatio } = MOTION_SPRINGS[name];
  return { type: "spring", visualDuration: duration / 1000, bounce: Math.max(0, 1 - dampingRatio) } satisfies Transition;
}

export const motionTokens = {
  open: tween("open"),
  fade: tween("fade"),
  disclose: tween("disclose"),
  discloseOut: tween("discloseOut"),
  zoom: tween("zoom"),
  zoomOut: tween("zoomOut"),
  release: spring("release"),
} satisfies Record<string, Transition>;


export function prefersReducedMotion() {
  if (typeof window === "undefined") return false;
  return (
    document.documentElement.dataset.reduceMotion === "true" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
