"use client";

/**
 * What the hold menus share (`HoldList`, `HoldWheel`): the menu's shape (`QuickMenu`, `QuickItem`) and the press
 * that opens one (`useHoldPress`), adapted from the Time Tracker's HoldWheel/Roda.
 *
 * The press, on touch: hold 350 ms (iOS Haptic Touch "fast") and the menu opens under the finger, already following
 * it; slide and let go on an option. Scrolling never opens a menu: a finger that moves more than 10 px before the
 * hold completes is a scroll or a swipe, a touch that lands while the page still scrolls only stops it, and a finger
 * already moving as the menu opens closes it. A hold released without sliding leaves the menu open, tapped like a
 * menu (iOS long-press menus do the same). The click a touch synthesizes after a pick is swallowed.
 * With a mouse: the right-click. From the keyboard: the menu key or Shift+F10 (cards), ↑ (tabs).
 */
import { useCallback, useEffect, useRef, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";

export interface QuickItem {
  key: string;
  /** Full name: the caption while lit, and the accessible name. */
  label: string;
  /** Shorter name, where room is tight (a wedge). */
  short?: string;
  /** Said after the name (the current status, "atual"). */
  hint?: string;
  /** A lucide icon element (sized by the menu) or any small node (a club's mark). */
  icon: ReactNode;
  /** The current state (the person's status, a game already in favorites): drawn in the accent. */
  active?: boolean;
}

export interface QuickMenu {
  /** The menu's title and accessible name. */
  title: string;
  items: QuickItem[];
  /** Wheel only: the hub's content before a wedge is lit. */
  hub?: ReactNode;
  /** Wheel only: half ring (fans up out of a tab) or full ring (around the finger). */
  shape?: "half" | "full";
  /**
   * An option was chosen. `next(menu)` opens a follow-up step in the same place (the list swaps its rows and gets a
   * "Voltar" row; the wheel opens a second ring at its hub), e.g. Status → the six statuses.
   */
  onPick: (key: string, next: (menu: QuickMenu) => void) => void;
}

/** Haptics on touch screens only (navigator.vibrate: Android; iOS ignores it). */
export function vibrate(ms: number) {
  try {
    if (window.matchMedia("(pointer: coarse)").matches) navigator.vibrate?.(ms);
  } catch {
    // Not allowed before a user gesture.
  }
}

/**
 * Swallows the click a touch synthesizes after a pick: one click, within a short window and, when `at` is given,
 * only near where the finger lifted (a quick tap on a menu row elsewhere is a real click).
 */
export function swallowNextClick(at?: { x: number; y: number }) {
  const handler = (event: Event) => {
    window.removeEventListener("click", handler, true);
    window.clearTimeout(timer);
    const click = event as globalThis.MouseEvent;
    if (at && Math.hypot(click.clientX - at.x, click.clientY - at.y) > 24) return;
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener("click", handler, true);
  const timer = window.setTimeout(() => window.removeEventListener("click", handler, true), 450);
}

/** Gives focus back to the trigger once a menu closed, unless something else (a sheet, another menu) took it. */
export function restoreFocus(el: HTMLElement | null | undefined, menuSelector: string) {
  const active = document.activeElement;
  const free = !active || active === document.body || Boolean(active.closest(menuSelector));
  if (free && el?.isConnected) el.focus({ preventScroll: true });
}

/** The hold (iOS Haptic Touch "fast"). */
const HOLD_MS = 350;
/** Touch: moving further than this before the hold completes is a swipe / scroll, not a hold. */
const SLOP = 10;
/** Touch: a finger already moving this soon after the menu opened is a swipe that began as the hold completed. */
const ARM_MS = 120;
/** Past this distance from the touch-down point the finger has slid (release = a pick, not "keep it open"). */
export const SLIDE_PX = 14;
const SCROLL_QUIET_MS = 140;

/** When something last scrolled: a touch that lands while the page still moves only stops it. */
let lastScroll = 0;
let scrollWatch = false;
function watchScroll() {
  if (scrollWatch || typeof window === "undefined") return;
  scrollWatch = true;
  window.addEventListener("scroll", () => (lastScroll = performance.now()), { capture: true, passive: true });
}

/** How the menu was asked for: a touch hold (drag mode), a right-click or a key (menu mode). */
export interface HoldOpen {
  via: "hold" | "context" | "key";
  /** The trigger element. */
  el: HTMLElement;
  /** Where: the finger, the pointer, or the element's centre for a key. */
  x: number;
  y: number;
}

export interface HoldHandlers {
  isOpen: () => boolean;
  /** Opens the menu; false = nothing to show (the press is then left alone). */
  open: (request: HoldOpen) => boolean;
  /** Drag mode: the finger is at (x, y); `slid` once it moved past `SLIDE_PX`. */
  drag: (x: number, y: number, slid: boolean) => void;
  /** Drag mode: the finger lifted. `slid` false = a plain hold: keep the menu open as a menu. */
  release: (slid: boolean) => void;
  cancel: () => void;
}

export interface HoldPressOptions {
  /** Which key opens the menu from the element: ↑ (a tab, like iOS) or the menu key / Shift+F10 (a card). */
  key?: "ArrowUp" | "menu";
}

interface Press {
  id: number;
  x: number;
  y: number;
  at: number;
  open: boolean;
  openedAt: number;
  slid: boolean;
  /** A swipe / scroll: nothing of ours happens on release. */
  gesture: boolean;
  timer: number;
  el: HTMLElement;
}

/** The element's centre (viewport px). */
export function centreOf(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** For a trigger element: a hold is never a text selection, a link drag or the system callout. */
export const holdTriggerClass = "select-none [-webkit-touch-callout:none] [-webkit-user-drag:none]";

/**
 * Props for a trigger: spread them on the element (a tab's link, a card's link) with `holdTriggerClass`. The
 * element's own click (the tap) is untouched; only the click a menu leaves behind is swallowed.
 */
export function useHoldPress(handlers: HoldHandlers, { key = "menu" }: HoldPressOptions = {}) {
  watchScroll();
  const api = useRef(handlers);
  useEffect(() => {
    api.current = handlers;
  });
  const press = useRef<Press | null>(null);
  const node = useRef<HTMLElement | null>(null);
  // Non-passive (React's touch listeners are passive): once the menu is open the page doesn't scroll under the slide.
  const onTouchMove = useCallback((event: TouchEvent) => {
    if (press.current?.open && event.cancelable) event.preventDefault();
  }, []);
  const ref = useCallback(
    (el: HTMLElement | null) => {
      node.current?.removeEventListener("touchmove", onTouchMove);
      node.current = el;
      el?.addEventListener("touchmove", onTouchMove, { passive: false });
    },
    [onTouchMove],
  );

  const openHold = () => {
    const p = press.current;
    if (!p || p.open || p.gesture) return;
    window.clearTimeout(p.timer);
    // The page scrolled under the still finger: not a hold.
    if (lastScroll > p.at || !api.current.open({ via: "hold", el: p.el, x: p.x, y: p.y })) {
      p.gesture = true;
      return;
    }
    p.open = true;
    p.openedAt = performance.now();
    vibrate(10);
  };
  const end = () => {
    const p = press.current;
    if (p) window.clearTimeout(p.timer);
    press.current = null;
  };

  // Unmounted mid-drag (layout switched phone → desktop, the card left the grid): no pointerup will come.
  useEffect(
    () => () => {
      const p = press.current;
      if (p?.open) api.current.cancel();
      if (p) window.clearTimeout(p.timer);
      press.current = null;
    },
    [],
  );

  return {
    ref,
    onPointerDown(event: PointerEvent<HTMLElement>) {
      // Touch and pen only: a mouse has the right-click (and keeps its drags and text selection).
      if (event.button !== 0 || event.pointerType === "mouse" || api.current.isOpen()) return;
      const now = performance.now();
      const fling = now - lastScroll < SCROLL_QUIET_MS;
      press.current = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        at: now,
        open: false,
        openedAt: 0,
        slid: false,
        gesture: fling,
        el: event.currentTarget,
        timer: fling ? 0 : window.setTimeout(openHold, HOLD_MS),
      };
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const p = press.current;
      if (!p || p.id !== event.pointerId) return;
      const d = Math.hypot(event.clientX - p.x, event.clientY - p.y);
      if (p.open && d > SLOP && performance.now() - p.openedAt < ARM_MS) {
        // Already moving as it opened: a swipe that began as the hold completed. The menu goes, picking nothing.
        p.open = false;
        p.gesture = true;
        api.current.cancel();
        return;
      }
      if (!p.open && !p.gesture && d > SLOP) {
        // A swipe or a scroll: no hold (and the tap's click won't come either).
        window.clearTimeout(p.timer);
        p.gesture = true;
      }
      if (p.open) {
        if (d >= SLIDE_PX) p.slid = true;
        api.current.drag(event.clientX, event.clientY, p.slid);
      }
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const p = press.current;
      if (!p || p.id !== event.pointerId) return;
      end();
      // A plain tap (or a swipe): the element's own click does what it always did.
      if (!p.open) return;
      swallowNextClick({ x: event.clientX, y: event.clientY });
      api.current.release(p.slid);
    },
    onPointerCancel(event: PointerEvent<HTMLElement>) {
      const p = press.current;
      if (!p || p.id !== event.pointerId) return;
      end();
      if (p.open) api.current.cancel();
    },
    /** Touch: a long press must not open the system's link menu. Mouse: the right-click opens the menu. */
    onContextMenu(event: MouseEvent<HTMLElement>) {
      const native = event.nativeEvent as globalThis.MouseEvent & { pointerType?: string };
      if (press.current || api.current.isOpen() || native.pointerType === "touch" || native.pointerType === "pen") {
        event.preventDefault();
        return;
      }
      const at = event.clientX + event.clientY > 0 ? { x: event.clientX, y: event.clientY } : centreOf(event.currentTarget);
      if (api.current.open({ via: "context", el: event.currentTarget, ...at })) event.preventDefault();
    },
    onKeyDown(event: KeyboardEvent<HTMLElement>) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const wanted =
        key === "ArrowUp" ? event.key === "ArrowUp" && !event.shiftKey : event.key === "ContextMenu" || (event.shiftKey && event.key === "F10");
      if (!wanted) return;
      if (api.current.open({ via: "key", el: event.currentTarget, ...centreOf(event.currentTarget) })) event.preventDefault();
    },
  };
}
