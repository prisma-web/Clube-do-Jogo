import { prefersReducedMotion } from "@/lib/motion";
import { distanceToPageEnd, isRestoringScroll, moveWithinPage, scrollToPageEnd } from "@/lib/scroll-restoration";

export interface ThreadScroll {
  distanceToEnd: () => number;
  toEnd: (behavior?: ScrollBehavior) => void;
  shift: (delta: number) => void;
  isRestoring: () => boolean;
  watch: (listener: () => void) => () => void;
}

export const pageScroll: ThreadScroll = {
  distanceToEnd: distanceToPageEnd,
  toEnd: scrollToPageEnd,
  shift: (delta) => moveWithinPage(window.scrollY + delta),
  isRestoring: isRestoringScroll,
  watch: (listener) => {
    window.addEventListener("scroll", listener, { passive: true });
    return () => window.removeEventListener("scroll", listener);
  },
};

export function boxScroll(element: HTMLElement | null): ThreadScroll {
  return {
    distanceToEnd: () => (element ? element.scrollHeight - element.scrollTop - element.clientHeight : 0),
    toEnd: (behavior = "instant") =>
      element?.scrollTo({ top: element.scrollHeight, behavior: prefersReducedMotion() ? "instant" : behavior }),
    shift: (delta) => {
      if (element) element.scrollTop += delta;
    },
    isRestoring: () => false,
    watch: (listener) => {
      if (!element) return () => {};
      element.addEventListener("scroll", listener, { passive: true });
      return () => element.removeEventListener("scroll", listener);
    },
  };
}
