"use client";

import { useCallback, useEffect, useRef, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";

export interface QuickItem {
  key: string;
  label: string;
  short?: string;
  hint?: string;
  icon: ReactNode;
  active?: boolean;
}

export interface QuickMenu {
  title: string;
  items: QuickItem[];
  hub?: ReactNode;
  shape?: "half" | "full";
  onPick: (key: string, next: (menu: QuickMenu) => void) => void;
}

export function pickItem(menu: QuickMenu, key: string, later: (menu: QuickMenu) => void): QuickMenu | null {
  const picked: { next: QuickMenu | null; done: boolean } = { next: null, done: false };
  menu.onPick(key, (next) => {
    if (!next.items.length) return;
    if (picked.done) later(next);
    else picked.next = next;
  });
  picked.done = true;
  return picked.next;
}

export function vibrate(ms: number) {
  try {
    if (window.matchMedia("(pointer: coarse)").matches) navigator.vibrate?.(ms);
  } catch {
  }
}

export function swallowNextClick(at?: { x: number; y: number }) {
  const stop = () => {
    window.removeEventListener("click", handler, true);
    window.removeEventListener("pointerdown", stop, true);
    window.clearTimeout(timer);
  };
  const handler = (event: globalThis.MouseEvent) => {
    stop();
    if (at && Math.hypot(event.clientX - at.x, event.clientY - at.y) > 24) return;
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener("click", handler, true);
  window.addEventListener("pointerdown", stop, true);
  const timer = window.setTimeout(stop, 450);
}

export function restoreFocus(el: HTMLElement | null | undefined, menuSelector: string) {
  const active = document.activeElement;
  const free = !active || active === document.body || Boolean(active.closest(menuSelector));
  if (free && el?.isConnected) el.focus({ preventScroll: true });
}

const HOLD_MS = 350;
const SLOP = 10;
const ARM_MS = 120;
export const SLIDE_PX = 14;
const SCROLL_QUIET_MS = 140;

let lastScroll = 0;
let scrollWatch = false;
function watchScroll() {
  if (scrollWatch || typeof window === "undefined") return;
  scrollWatch = true;
  window.addEventListener("scroll", () => (lastScroll = performance.now()), { capture: true, passive: true });
}

export interface HoldOpen {
  via: "hold" | "context" | "key";
  el: HTMLElement;
  x: number;
  y: number;
}

export interface HoldHandlers {
  isOpen: () => boolean;
  open: (request: HoldOpen) => boolean;
  drag: (x: number, y: number, slid: boolean) => void;
  release: (slid: boolean) => void;
  cancel: () => void;
}

export interface HoldPressOptions {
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
  gesture: boolean;
  timer: number;
  el: HTMLElement;
}

export function centreOf(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

export const holdTriggerClass = "select-none [-webkit-touch-callout:none] [-webkit-user-drag:none]";

export function useHoldPress(handlers: HoldHandlers, { key = "menu" }: HoldPressOptions = {}) {
  watchScroll();
  const api = useRef(handlers);
  useEffect(() => {
    api.current = handlers;
  });
  const press = useRef<Press | null>(null);
  const node = useRef<HTMLElement | null>(null);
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
        p.open = false;
        p.gesture = true;
        api.current.cancel();
        return;
      }
      if (!p.open && !p.gesture && d > SLOP) {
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
