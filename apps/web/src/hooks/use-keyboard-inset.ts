"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import {
  TEXT_FIELD_SELECTOR,
  createKeyboardTracker,
  nextTypingState,
  type KeyboardReading,
  type TypingState,
} from "@/lib/keyboard";

/**
 * The on-screen keyboard, for the whole app (rules in docs/design-system.md › Celulares pequenos › Teclado na tela).
 *
 * Android (the root layout's `interactive-widget=resizes-content`): the keyboard shrinks the layout viewport, so
 * fixed layers, `dvh` and the page already end above it; nothing has to be lifted. iOS: the keyboard only covers
 * the bottom of the layout viewport, and `useKeyboardInset()` / `--keyboard-inset` say by how much.
 */

const closed: KeyboardReading = { open: false, overlay: 0, shrink: 0 };
let reading = closed;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Height of the keyboard over the layout viewport, in px: 0 when there is none, on Android (the layout viewport
 * already ends above it) and while the page is pinch-zoomed. Layers pinned to the bottom lift themselves by it.
 */
export function useKeyboardInset() {
  return useSyncExternalStore(
    subscribe,
    () => reading.overlay,
    () => 0,
  );
}

function focusedTextField() {
  const element = document.activeElement;
  return element instanceof HTMLElement && element.matches(TEXT_FIELD_SELECTOR) ? element : null;
}

/**
 * Brings the focused field back into view when the keyboard (or a rotation) took the space it was in: inside
 * its own scroll area (a sheet that shrank under it) and inside the visible part of the screen. A field that is
 * already visible, such as the composer pinned above the keyboard, is left alone.
 */
function revealFocusedField() {
  const field = focusedTextField();
  if (!field) return;
  const viewport = window.visualViewport;
  let top = viewport ? viewport.offsetTop : 0;
  let bottom = top + (viewport ? viewport.height : window.innerHeight);
  for (let parent = field.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent);
    if (overflowY !== "auto" && overflowY !== "scroll") continue;
    const rect = parent.getBoundingClientRect();
    top = Math.max(top, rect.top);
    bottom = Math.min(bottom, rect.bottom);
  }
  const rect = field.getBoundingClientRect();
  if (rect.top >= top && rect.bottom <= bottom) return;
  // A field taller than the space left shows its top (its label and first lines).
  field.scrollIntoView({ block: rect.height <= bottom - top ? "nearest" : "start" });
}

/**
 * Mounted once, in the root layout. Reads the viewport on every change and publishes, on `<html>`:
 * - `data-typing` while a text field has the focus on a touch screen and its keyboard is up (the tab bar, its
 *   fade and other floating chrome hide; the conversation composer drops to the bottom edge);
 * - `--keyboard-inset` and `--visible-height` while a keyboard covers the page (iOS), for `Sheet`;
 * - `--keyboard-shrink` while the keyboard shrank the layout viewport (Android), for full-screen backgrounds and
 *   viewport-sized media that must not rescale (`--svh` in styles/base.css).
 * The focused field comes back into view when the keyboard opens and after a rotation.
 */
export function KeyboardState() {
  useEffect(() => {
    const root = document.documentElement;
    const touch = window.matchMedia("(pointer: coarse)");
    const read = createKeyboardTracker();
    let typing: TypingState = { typing: false, seen: false };
    let width = root.clientWidth;
    let reveal = 0;
    let settle = 0;

    const published = new Map<string, number>();
    const publish = (name: string, value: number) => {
      if ((published.get(name) ?? 0) === value) return;
      published.set(name, value);
      if (value) root.style.setProperty(name, `${value}px`);
      else root.style.removeProperty(name);
    };

    const update = () => {
      const viewport = window.visualViewport;
      const previous = reading;
      const next = read({
        width: root.clientWidth,
        height: root.clientHeight,
        visualHeight: viewport ? viewport.height : root.clientHeight,
        visualTop: viewport ? viewport.offsetTop : 0,
        scale: viewport ? viewport.scale : 1,
      });
      const rotated = root.clientWidth !== width;
      width = root.clientWidth;

      const wasTyping = typing.typing;
      typing = nextTypingState(typing, touch.matches && Boolean(focusedTextField()), next.open);
      if (typing.typing !== wasTyping) {
        if (typing.typing) root.dataset.typing = "";
        else delete root.dataset.typing;
      }

      publish("--keyboard-inset", next.overlay);
      publish("--visible-height", next.overlay && viewport ? Math.round(viewport.height) : 0);
      // Touch screens only: a desktop window made shorter is not a keyboard, and its media should follow it.
      publish("--keyboard-shrink", touch.matches ? next.shrink : 0);

      if (next.open !== previous.open || next.overlay !== previous.overlay || next.shrink !== previous.shrink) {
        reading = next.open ? next : closed;
        listeners.forEach((listener) => listener());
      }
      // After the layers moved (next frame), and once more when the keyboard's own animation has settled.
      if ((next.open && (!previous.open || next.overlay !== previous.overlay)) || (rotated && next.open)) {
        cancelAnimationFrame(reveal);
        window.clearTimeout(settle);
        reveal = requestAnimationFrame(revealFocusedField);
        settle = window.setTimeout(revealFocusedField, 320);
      }
    };
    // focusout comes before the next field's focusin: look again once the focus has settled.
    const later = () => window.setTimeout(update, 0);

    update();
    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", update);
    viewport?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    window.addEventListener("pageshow", update);
    document.addEventListener("visibilitychange", update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", later);
    touch.addEventListener("change", update);
    return () => {
      viewport?.removeEventListener("resize", update);
      viewport?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("pageshow", update);
      document.removeEventListener("visibilitychange", update);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", later);
      touch.removeEventListener("change", update);
      cancelAnimationFrame(reveal);
      window.clearTimeout(settle);
      delete root.dataset.typing;
      for (const name of ["--keyboard-inset", "--visible-height", "--keyboard-shrink"]) root.style.removeProperty(name);
    };
  }, []);
  return null;
}

/**
 * Pages read from the bottom (a conversation, the notes journal) keep their bottom edge when the screen's height
 * changes (the keyboard opening or closing, a rotation) or typing starts or stops: someone at the end stays at the end, with the latest
 * entry right above the field; someone further up keeps the same last visible line, as in a chat app.
 * `atEnd` says whether the page was at its end before the change (a ref kept by the page's scroll listener).
 */
export function useBottomAnchor(atEnd: () => boolean, scrollToEnd: () => void) {
  const latest = useRef({ atEnd, scrollToEnd });
  useEffect(() => {
    latest.current = { atEnd, scrollToEnd };
  });
  useEffect(() => {
    const root = document.documentElement;
    let width = root.clientWidth;
    let height = root.clientHeight;
    const onResize = () => {
      const change = height - root.clientHeight;
      const sameWidth = root.clientWidth === width;
      width = root.clientWidth;
      height = root.clientHeight;
      if (latest.current.atEnd()) latest.current.scrollToEnd();
      else if (sameWidth && change) window.scrollBy({ top: change, behavior: "instant" });
    };
    // Typing starts or stops (the page's room for the tab bar goes or comes back) without a resize: a hardware
    // keyboard, or the focus leaving before the keyboard closes.
    const typing = new MutationObserver(() => {
      if (latest.current.atEnd()) latest.current.scrollToEnd();
    });
    typing.observe(root, { attributes: true, attributeFilter: ["data-typing"] });
    window.addEventListener("resize", onResize);
    return () => {
      typing.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, []);
}
