"use client";

import { useEffect, useState } from "react";

/**
 * Height of the on-screen keyboard over the layout viewport, in px: 0 when there is none, when the browser already
 * shrinks the layout viewport, or while the page is pinch-zoomed (a zoomed visual viewport is not a keyboard).
 *
 * Chrome on Android (since 108) and Safari on iOS only shrink the *visual* viewport when the keyboard opens: a
 * `position: fixed; bottom: 0` layer stays at the bottom of the layout viewport, under the keyboard. Layers that
 * hold a text field (the conversation composer, sheets) lift themselves by this inset.
 */
export function readKeyboardInset() {
  const viewport = window.visualViewport;
  if (!viewport || viewport.scale > 1.01) return 0;
  const hidden = document.documentElement.clientHeight - (viewport.offsetTop + viewport.height);
  return hidden > 80 ? Math.round(hidden) : 0;
}

export function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => setInset(readKeyboardInset());
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}

/**
 * Publishes the keyboard inset as `--keyboard-inset` and the visible height as `--visible-height` on `<html>` while
 * the keyboard is open (mounted once, in the root layout), so CSS-only layers such as `Sheet` can sit above it.
 * When it opens, the focused field is brought back into view inside its own scroll area (the sheet shrank under it).
 */
export function KeyboardInsetVariable() {
  const inset = useKeyboardInset();
  useEffect(() => {
    const root = document.documentElement;
    if (!inset) {
      root.style.removeProperty("--keyboard-inset");
      root.style.removeProperty("--visible-height");
      return;
    }
    root.style.setProperty("--keyboard-inset", `${inset}px`);
    root.style.setProperty("--visible-height", `${Math.round(window.visualViewport!.height)}px`);
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused.matches("input, textarea, [contenteditable='true']"))
      requestAnimationFrame(() => focused.scrollIntoView({ block: "nearest" }));
  }, [inset]);
  return null;
}
