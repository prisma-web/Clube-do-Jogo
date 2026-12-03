"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import {
  installKeyboard,
  keyboardCover,
  keyboardHeight,
  overlayKeyboardActive,
  subscribeKeyboard,
} from "@/lib/keyboard";
import { prefersReducedMotion } from "@/lib/motion";

export function useKeyboardInset() {
  return useSyncExternalStore(subscribeKeyboard, keyboardCover, () => 0);
}

export function KeyboardState() {
  useEffect(() => installKeyboard(), []);
  return null;
}

export function useBottomAnchor(atEnd: () => boolean, scrollToEnd: () => void) {
  const latest = useRef({ atEnd, scrollToEnd });
  useEffect(() => {
    latest.current = { atEnd, scrollToEnd };
  });
  useEffect(() => {
    const root = document.documentElement;
    let width = root.clientWidth;
    let height = root.clientHeight;
    let keyboard = keyboardHeight();
    let frame = 0;
    const onResize = () => {
      const change = height - root.clientHeight;
      const sameWidth = root.clientWidth === width;
      width = root.clientWidth;
      height = root.clientHeight;
      if (overlayKeyboardActive() && sameWidth) return;
      if (latest.current.atEnd()) latest.current.scrollToEnd();
      else if (sameWidth && change) window.scrollBy({ top: change, behavior: "instant" });
    };
    const typing = new MutationObserver(() => {
      if (!overlayKeyboardActive() && latest.current.atEnd()) latest.current.scrollToEnd();
    });
    const unsubscribe = subscribeKeyboard(() => {
      const next = keyboardHeight();
      const rose = next > keyboard;
      keyboard = next;
      if (!rose || !overlayKeyboardActive() || !latest.current.atEnd()) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        window.scrollTo({ top: root.scrollHeight, behavior: prefersReducedMotion() ? "instant" : "smooth" });
      });
    });
    typing.observe(root, { attributes: true, attributeFilter: ["data-typing", "data-kb-open"] });
    window.addEventListener("resize", onResize);
    return () => {
      typing.disconnect();
      unsubscribe();
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", onResize);
    };
  }, []);
}
