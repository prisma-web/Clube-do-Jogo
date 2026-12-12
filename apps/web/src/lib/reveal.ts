"use client";

import { useLayoutEffect, type RefObject } from "react";
import { SKELETON_FADE_MS } from "@clube-do-jogo/domain";

export function useRevealOnLeave(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    return () => {
      const parent = node.parentElement;
      if (!parent) return;
      const before = new Set(parent.children);
      const previewed = node.querySelector("[data-preview]") !== null;
      queueMicrotask(() => {
        for (const child of parent.children) {
          if (before.has(child) || child.hasAttribute("data-skeleton")) continue;
          const targets = previewed ? child.querySelectorAll("[data-reveal]") : [child];
          for (const target of targets) target.animate([{ opacity: 0 }, { opacity: 1 }], { duration: SKELETON_FADE_MS, easing: "ease-out" });
        }
      });
    };
  }, [ref]);
}
