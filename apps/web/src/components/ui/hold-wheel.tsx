"use client";

/**
 * Roda (hold wheel): a radial quick menu that opens where a hold happens. A shortcut, never the only way: the
 * element's tap still does what it always did, and everything in a wheel is also reachable elsewhere.
 * Adapted from the hold wheel of Paulo's Time Tracker (HoldWheel.tsx / Roda.tsx) to this design system.
 *
 * Two shapes:
 *  - `half`: a half ring fanning up out of a tab (the phone tab bar: Clube → the person's clubs);
 *  - `full`: a full ring around the finger (a game cover: Registrar, Status, Favorito, Lista, Votação…).
 *
 * Ways in (`useHoldWheel` wires them to the trigger):
 *  - **drag** (touch): hold 350 ms, slide, let go. The pick is the wedge under the finger or, elsewhere, the
 *    DIRECTION from where the finger touched down (so a flick works even when the ring had to move to stay on
 *    screen). Too short = cancel. A slide that starts before the hold completes is a scroll and opens nothing; a
 *    touch that lands while the page still scrolls only stops it; a finger already moving as the wheel opens closes
 *    it. A hold released without sliding stays open as a menu (tap a wedge; tap outside or the hub to cancel).
 *  - **right-click** (mouse) and the **keyboard** (the menu key or Shift+F10 on a card, ↑ on a tab) open it as a
 *    menu: ← → (↑ ↓) + Enter, digits 1–9, Esc.
 * Back / Esc closes it (`useBackDismiss`). One wheel at a time, in a tiny module store; `<HoldWheelLayer />`
 * (mounted once, by the shell) draws it. A pick can open another wheel in the same place (`onPick`'s `at`):
 * that is how a wedge leads to a second step (Status → the six statuses, Votação → which club).
 */
import { AnimatePresence, motion, useIsPresent, type Variants } from "motion/react";
import {
  useCallback,
  useEffect,
  useRef,
  useSyncExternalStore,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useBackDismiss } from "@/hooks/use-back-dismiss";
import { motionTokens, prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

export interface WheelItem {
  key: string;
  /** Full name: the caption while lit, and the accessible name. */
  label: string;
  /** Shorter name drawn inside the wedge (default: the label, truncated). */
  short?: string;
  /** Caption after the name while lit (e.g. the current status). */
  hint?: string;
  /** A lucide icon element (sized by the wheel) or any small node (a club's mark). */
  icon: ReactNode;
  /** The current state (the person's status, a game already in favorites): drawn in the accent. */
  active?: boolean;
}

export type WheelShape = "half" | "full";

export interface WheelSpec {
  /** Caption before a wedge is lit, and the menu's accessible name. */
  title: string;
  /** The hub's content before a wedge is lit. */
  hub: ReactNode;
  items: WheelItem[];
  shape?: WheelShape;
  /** `at`: the hub's centre, where a follow-up wheel can open (with the same element to give focus back to). */
  onPick: (key: string, at: { x: number; y: number; returnFocus: HTMLElement | null }) => void;
}

/** Haptics on touch screens only (navigator.vibrate: Android; iOS ignores it). */
function vibrate(ms: number) {
  try {
    if (window.matchMedia("(pointer: coarse)").matches) navigator.vibrate?.(ms);
  } catch {
    // Not allowed before a user gesture.
  }
}

// ───────────────────────── geometry ─────────────────────────

/** Below this distance a slide picks nothing (release = cancel in drag mode). */
const DEAD = 20;
/** Half ring: a slide this far below the horizon still counts as the edge wedge; further down = cancel. */
const SLACK = 25;
const BAND = 64;
const HUB = 30;
const GAP = 4;
const MARGIN = 8;
const PUSH = 6;
/** Icons and names sit a little outside the band's middle, where a wedge is wider. */
const OUT = 5;
/** Room kept above the ring for its caption. */
const CAPTION = 48;

interface Geo {
  full: boolean;
  n: number;
  /** Degrees per wedge. */
  span: number;
  R0: number;
  R1: number;
  /** Half the box width (box centre = hub). */
  R: number;
  /** Max label width inside a wedge. */
  labelW: number;
}

/** The ring for `n` wedges: the mid radius grows so each wedge keeps room for its name, up to the screen's width. */
function geometry(shape: WheelShape, n: number): Geo {
  const full = shape === "full";
  const span = (full ? 360 : 180) / Math.max(1, n);
  const fit = window.innerWidth / 2 - MARGIN - PUSH - 2 - BAND / 2;
  const mid = Math.max(full ? 82 : 86, Math.min(136, fit, (76 * n) / (full ? 2 * Math.PI : Math.PI)));
  const R0 = mid - BAND / 2;
  const R1 = mid + BAND / 2;
  const chord = 2 * (mid + OUT) * Math.sin(((Math.min(span, 120) / 2) * Math.PI) / 180);
  return { full, n, span, R0, R1, R: R1 + PUSH + 2, labelW: Math.max(40, Math.min(84, chord - 4)) };
}

/** Wedge i's centre angle (degrees counter-clockwise from →; screen up = 90). Half: left → right; full: from the
 * top, clockwise. */
const angleOf = (g: Geo, i: number) => (g.full ? 90 - g.span * i : 180 - g.span * (i + 0.5));

/** The wedge at angle `a` (degrees, counter-clockwise from →). */
function indexAt(g: Geo, a: number) {
  if (g.full) return (((Math.round((90 - a) / g.span) % g.n) + g.n) % g.n);
  return Math.min(g.n - 1, Math.max(0, Math.floor((180 - a) / g.span)));
}

/** The wedge a direction (dx, dy from the touch-down point) points at; null = cancel. */
function pickAt(g: Geo, dx: number, dy: number): number | null {
  if (Math.hypot(dx, dy) < DEAD) return null;
  let a = (Math.atan2(-dy, dx) * 180) / Math.PI; // (-180, 180]
  if (!g.full && a < 0) {
    if (a > -SLACK) a = 0;
    else if (a < -180 + SLACK) a = 180;
    else return null;
  }
  return indexAt(g, a);
}

/** The wedge under a point (dx, dy from the hub); null = not on the ring. */
function wedgeAt(g: Geo, dx: number, dy: number): number | null {
  const d = Math.hypot(dx, dy);
  if (d > g.R1 + 8 || d < g.R0 - 4 || (!g.full && dy > 4)) return null;
  const a = (Math.atan2(-dy, dx) * 180) / Math.PI;
  return indexAt(g, g.full ? a : Math.max(0, Math.min(180, a)));
}

/** Where the hub goes: on the trigger when the ring fits there, else pulled in so the whole ring is on screen. */
function hubOf(g: Geo, x: number, y: number) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cx = vw < 2 * (g.R + MARGIN) ? vw / 2 : Math.max(g.R + MARGIN, Math.min(vw - g.R - MARGIN, x));
  const top = g.R + MARGIN + CAPTION;
  const cy = g.full ? Math.max(top, Math.min(vh - g.R - MARGIN, y)) : Math.max(top, y);
  return { cx, cy };
}

// ───────────────────────── store ─────────────────────────

interface WheelRequest {
  spec: WheelSpec;
  mode: "drag" | "tap";
  /** Where the hub wants to be (viewport px). */
  x: number;
  y: number;
  /** Drag mode: where the finger touched down (directions are measured from here). */
  ox: number;
  oy: number;
  /** Focus goes back here when it closes. */
  returnFocus?: HTMLElement | null;
  /** Opened from the keyboard: the menu takes focus. */
  keyboard?: boolean;
}

interface WheelState {
  req: WheelRequest | null;
  seq: number;
  hl: number | null;
  /** The last close was a pick (the exit plays as a confirmation). */
  picked: boolean;
}

let state: WheelState = { req: null, seq: 0, hl: null, picked: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<WheelState>) => {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
};
const subscribe = (callback: () => void) => {
  listeners.add(callback);
  return () => void listeners.delete(callback);
};
const getState = () => state;
const getServerState = () => state;
let committing = 0;

function close(picked: boolean, restoreFocus = true) {
  const req = state.req;
  if (!req) return;
  cancelAnimationFrame(committing);
  committing = 0;
  set({ req: null, picked });
  const el = req.returnFocus;
  if (restoreFocus && el?.isConnected) el.focus({ preventScroll: true });
}

export const holdWheel = {
  isOpen: () => state.req !== null,
  /** Opens a wheel as a menu at (x, y): for a button ("…") or a follow-up step. */
  openAt(spec: WheelSpec, x: number, y: number, options: { returnFocus?: HTMLElement | null; keyboard?: boolean } = {}) {
    holdWheel.open({ spec, mode: "tap", x, y, ox: x, oy: y, ...options });
  },
  open(req: WheelRequest) {
    if (!req.spec.items.length) return;
    set({ req, seq: state.seq + 1, hl: req.keyboard ? 0 : null, picked: false });
    vibrate(10);
  },
  /** Drag mode: the finger is at (x, y). */
  drag(x: number, y: number) {
    const req = state.req;
    if (!req) return;
    const g = geometry(req.spec.shape ?? "half", req.spec.items.length);
    const { cx, cy } = hubOf(g, req.x, req.y);
    holdWheel.highlight(wedgeAt(g, x - cx, y - cy) ?? pickAt(g, x - req.ox, y - req.oy));
  },
  highlight(i: number | null) {
    if (i === state.hl) return;
    set({ hl: i });
    if (i !== null) vibrate(6);
  },
  /** Commits wedge `i` (default: the lit one; nothing lit = cancel). */
  commit(i: number | null = state.hl) {
    const req = state.req;
    if (!req || committing) return;
    const item = i === null ? undefined : req.spec.items[i];
    if (!item) return close(false);
    const g = geometry(req.spec.shape ?? "half", req.spec.items.length);
    const { cx, cy } = hubOf(g, req.x, req.y);
    set({ hl: i });
    // A pick that opens a follow-up wheel hands it the focus to return to.
    close(true, false);
    vibrate(8);
    req.spec.onPick(item.key, { x: cx, y: cy, returnFocus: req.returnFocus ?? null });
    // Nothing else took the focus (no follow-up wheel, no sheet): back to the trigger. The leaving menu may still
    // hold it while it animates out.
    const active = document.activeElement;
    const free = !active || active === document.body || Boolean(active.closest(".hold-wheel"));
    if (!state.req && free && req.returnFocus?.isConnected) req.returnFocus.focus({ preventScroll: true });
  },
  /** Tap mode: light the wedge up (painted once, so the wheel leaves showing the choice), then commit. */
  tapCommit(i: number) {
    if (!state.req || committing) return;
    set({ hl: i });
    committing = requestAnimationFrame(() => {
      committing = 0;
      holdWheel.commit(i);
    });
  },
  cancel: () => close(false),
  /** A hold released without sliding: the wheel stays open, now tapped like a menu. */
  toTap() {
    const req = state.req;
    if (!req || req.mode === "tap") return;
    set({ req: { ...req, mode: "tap" }, hl: null });
  },
};

// ───────────────────────── trigger ─────────────────────────

/** The hold (iOS Haptic Touch "fast"). */
const HOLD_MS = 350;
/** Touch: moving further than this before the hold completes is a swipe / scroll, not a hold. */
const SLOP = 10;
/** Touch: a finger already moving this soon after the wheel opened is a swipe that began as the hold completed. */
const ARM_MS = 120;
/** Mouse (tabs only): press and flick this far opens the wheel at once, already sliding. */
const FLICK_PX = 12;
const SCROLL_QUIET_MS = 140;

/** When something last scrolled: a touch that lands while the page still moves only stops it. */
let lastScroll = 0;
let scrollWatch = false;
function watchScroll() {
  if (scrollWatch || typeof window === "undefined") return;
  scrollWatch = true;
  window.addEventListener("scroll", () => (lastScroll = performance.now()), { capture: true, passive: true });
}

/** Swallows the click a touch synthesizes after a pick: one click, within a short window. */
function swallowNextClick() {
  const handler = (event: Event) => {
    window.removeEventListener("click", handler, true);
    window.clearTimeout(timer);
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener("click", handler, true);
  const timer = window.setTimeout(() => window.removeEventListener("click", handler, true), 450);
}

interface Press {
  id: number;
  x: number;
  y: number;
  at: number;
  open: boolean;
  openedAt: number;
  moved: boolean;
  /** A swipe / scroll: nothing of ours happens on release. */
  gesture: boolean;
  touch: boolean;
  timer: number;
  el: HTMLElement;
}

export interface HoldWheelOptions {
  /** Where the hub goes: on the element's centre (a tab) or under the finger (a card). Default: element. */
  anchor?: "element" | "pointer";
  /** A mouse press-and-flick opens it too (tabs). Cards leave the mouse to clicks, drags and the right-click. */
  mouse?: boolean;
  /** Which key opens it from the element: ↑ (a tab, like iOS) or the menu key / Shift+F10 (a card). */
  key?: "ArrowUp" | "menu";
}

/** For a trigger element: a hold is never a text selection, a link drag or the system callout. */
export const holdWheelTriggerClass = "select-none [-webkit-touch-callout:none] [-webkit-user-drag:none]";

const centre = (el: HTMLElement) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

/**
 * Props for a trigger: spread them on the element (a tab's link, a card's link) and give it the
 * `hold-wheel-trigger` class so a hold is never a text selection, a link drag or the system callout. `spec` is
 * read when the wheel opens; null = no wheel (the props then do nothing). The element's own click (the tap) is
 * untouched: only the click a wheel leaves behind is swallowed.
 */
export function useHoldWheel(
  spec: () => WheelSpec | null,
  { anchor = "element", mouse = false, key = "ArrowUp" }: HoldWheelOptions = {},
) {
  watchScroll();
  const specRef = useRef(spec);
  useEffect(() => {
    specRef.current = spec;
  });
  const press = useRef<Press | null>(null);
  const node = useRef<HTMLElement | null>(null);
  // Non-passive (React's touch listeners are passive): once the wheel is open the page doesn't scroll under the slide.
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

  const show = (req: Omit<WheelRequest, "spec">) => {
    const s = specRef.current();
    if (!s?.items.length) return false;
    holdWheel.open({ ...req, spec: s });
    return true;
  };
  const openDrag = () => {
    const p = press.current;
    if (!p || p.open || p.gesture) return;
    window.clearTimeout(p.timer);
    // The page scrolled under the still finger: not a hold.
    if (lastScroll > p.at) {
      p.gesture = true;
      return;
    }
    const at = anchor === "pointer" ? { x: p.x, y: p.y } : centre(p.el);
    if (!show({ mode: "drag", ...at, ox: p.x, oy: p.y, returnFocus: null })) {
      p.gesture = true;
      return;
    }
    p.open = true;
    p.openedAt = performance.now();
  };
  const end = () => {
    const p = press.current;
    if (p) window.clearTimeout(p.timer);
    press.current = null;
  };

  // Unmounted mid-drag (layout switched phone → desktop, the card left the grid): no pointerup will come.
  useEffect(
    () => () => {
      if (press.current?.open) holdWheel.cancel();
      const p = press.current;
      if (p) window.clearTimeout(p.timer);
      press.current = null;
    },
    [],
  );

  return {
    ref,
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (event.button !== 0 || holdWheel.isOpen()) return;
      const touch = event.pointerType !== "mouse";
      if (!touch && !mouse) return;
      const el = event.currentTarget;
      const now = performance.now();
      const fling = touch && now - lastScroll < SCROLL_QUIET_MS;
      press.current = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        at: now,
        open: false,
        openedAt: 0,
        moved: false,
        gesture: fling,
        touch,
        el,
        timer: fling ? 0 : window.setTimeout(openDrag, HOLD_MS),
      };
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const p = press.current;
      if (!p || p.id !== event.pointerId) return;
      const d = Math.hypot(event.clientX - p.x, event.clientY - p.y);
      if (p.open && p.touch && d > SLOP && performance.now() - p.openedAt < ARM_MS) {
        // Already moving as it opened: a swipe that began as the hold completed. The wheel goes, picking nothing.
        p.open = false;
        p.gesture = true;
        holdWheel.cancel();
        return;
      }
      if (d >= DEAD) p.moved = true;
      if (!p.open && !p.gesture) {
        if (!p.touch) {
          if (d > FLICK_PX) openDrag();
        } else if (d > SLOP) {
          // A swipe or a scroll: no hold (and the tap's click won't come either).
          window.clearTimeout(p.timer);
          p.gesture = true;
        }
      }
      if (p.open) holdWheel.drag(event.clientX, event.clientY);
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const p = press.current;
      if (!p || p.id !== event.pointerId) return;
      end();
      // A plain tap (or a swipe): the element's own click does what it always did.
      if (!p.open) return;
      swallowNextClick();
      if (p.moved) holdWheel.commit();
      else holdWheel.toTap();
    },
    onPointerCancel(event: PointerEvent<HTMLElement>) {
      const p = press.current;
      if (!p || p.id !== event.pointerId) return;
      end();
      if (p.open) holdWheel.cancel();
    },
    /** Touch: a long press must not open the system's link menu. Mouse: the right-click opens the wheel. */
    onContextMenu(event: MouseEvent<HTMLElement>) {
      const p = press.current;
      if (p?.touch || holdWheel.isOpen()) {
        event.preventDefault();
        return;
      }
      // A touch long-press that landed while the page scrolled: still no system menu over a card.
      if ((event.nativeEvent as PointerEvent["nativeEvent"]).pointerType === "touch") {
        event.preventDefault();
        return;
      }
      const at = anchor === "pointer" && event.clientX + event.clientY > 0 ? { x: event.clientX, y: event.clientY } : centre(event.currentTarget);
      if (show({ mode: "tap", ...at, ox: at.x, oy: at.y, returnFocus: event.currentTarget })) event.preventDefault();
    },
    onKeyDown(event: KeyboardEvent<HTMLElement>) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const wanted =
        key === "ArrowUp" ? event.key === "ArrowUp" && !event.shiftKey : event.key === "ContextMenu" || (event.shiftKey && event.key === "F10");
      if (!wanted) return;
      const c = centre(event.currentTarget);
      if (show({ mode: "tap", ...c, ox: c.x, oy: c.y, returnFocus: event.currentTarget, keyboard: true })) event.preventDefault();
    },
  };
}

// ───────────────────────── the wheel ─────────────────────────

function wedgePath(g: Geo, a: number) {
  const pt = (r: number, deg: number): [number, number] => [
    g.R + r * Math.cos((deg * Math.PI) / 180),
    g.R - r * Math.sin((deg * Math.PI) / 180),
  ];
  // Constant-width gaps: a bigger angular inset near the hub than at the rim.
  const half = g.span / 2;
  const ho = half - ((GAP / 2 / g.R1) * 180) / Math.PI;
  const hi = half - ((GAP / 2 / g.R0) * 180) / Math.PI;
  const [x1, y1] = pt(g.R1, a + ho);
  const [x2, y2] = pt(g.R1, a - ho);
  const [x3, y3] = pt(g.R0, a - hi);
  const [x4, y4] = pt(g.R0, a + hi);
  const large = 2 * ho > 180 ? 1 : 0;
  return `M${x1},${y1} A${g.R1},${g.R1} 0 ${large} 1 ${x2},${y2} L${x3},${y3} A${g.R0},${g.R0} 0 ${large} 0 ${x4},${y4} Z`;
}

/** Fans out of the trigger with the `snappy` spring; a pick leaves as a slight swell, a cancel sinks back.
 * Reduce Motion: a plain fade. */
const ringVariants: Variants = {
  hidden: (reduced: boolean) => (reduced ? { opacity: 0 } : { opacity: 0, scale: 0.4, rotate: -24 }),
  shown: { opacity: 1, scale: 1, rotate: 0, transition: { ...motionTokens.snappy, opacity: { duration: 0.1 } } },
  gone: ({ picked, reduced }: { picked: boolean; reduced: boolean }) =>
    reduced
      ? { opacity: 0, transition: { duration: 0.12 } }
      : picked
        ? { opacity: 0, scale: 1.05, transition: { duration: 0.15, ease: "easeOut" } }
        : { opacity: 0, scale: 0.6, transition: { duration: 0.13, ease: "easeOut" } },
};

/** Mount once (the shell does): draws whichever wheel is open. */
export function HoldWheelLayer() {
  const s = useSyncExternalStore(subscribe, getState, getServerState);
  useBackDismiss(Boolean(s.req), holdWheel.cancel);
  useEffect(() => {
    if (!s.req) return;
    const n = s.req.spec.items.length;
    const full = s.req.spec.shape === "full";
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      let handled = true;
      const digit = /^[1-9]$/.test(event.key) ? Number(event.key) - 1 : -1;
      const next = event.key === "ArrowRight" || (full && event.key === "ArrowDown");
      const prev = event.key === "ArrowLeft" || (full && event.key === "ArrowUp");
      if (event.key === "Escape") holdWheel.cancel();
      else if (event.key === "Enter" || event.key === " ") holdWheel.commit();
      else if (event.key === "Tab") holdWheel.cancel();
      else if (next || prev) {
        const i = state.hl ?? (next ? -1 : n);
        holdWheel.highlight((i + (next ? 1 : -1) + n) % n);
      } else if (digit >= 0 && digit < n) holdWheel.tapCommit(digit);
      else handled = false;
      if (handled) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [s.req]);
  if (typeof document === "undefined") return null;
  const reduced = prefersReducedMotion();
  // `custom`: a closed wheel can't get new props, so how it leaves (picked or cancelled) comes through here.
  return createPortal(
    <AnimatePresence custom={{ picked: s.picked, reduced }}>
      {s.req && <Wheel key={s.seq} req={s.req} hl={s.hl} reduced={reduced} />}
    </AnimatePresence>,
    document.body,
  );
}

function Wheel({ req, hl, reduced }: { req: WheelRequest; hl: number | null; reduced: boolean }) {
  // Leaving: taps go through at once.
  const present = useIsPresent();
  const menu = useRef<HTMLDivElement>(null);
  const { spec } = req;
  const shape = spec.shape ?? "half";
  const g = geometry(shape, spec.items.length);
  const { cx, cy } = hubOf(g, req.x, req.y);
  const tap = req.mode === "tap";
  const lit = hl === null ? null : (spec.items[hl] ?? null);
  const H = g.full ? 2 * g.R : g.R + HUB + 4;
  const pt = (r: number, a: number): [number, number] => [
    g.R + r * Math.cos((a * Math.PI) / 180),
    g.R - r * Math.sin((a * Math.PI) / 180),
  ];
  // Many wedges: a slightly smaller name, so it still fits its wedge.
  const small = g.labelW < 60;
  const idBase = `hold-wheel-${req.x | 0}-${req.y | 0}`;

  useEffect(() => {
    if (req.mode === "tap") menu.current?.focus({ preventScroll: true });
  }, [req.mode]);

  const onTapDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!tap) return;
    event.preventDefault();
    event.stopPropagation();
    // The wheel is gone before this tap's click: it must not reach what's underneath.
    swallowNextClick();
    if (committing) return; // the pick lands on the next frame
    const i = wedgeAt(g, event.clientX - cx, event.clientY - cy);
    if (i !== null) holdWheel.tapCommit(i);
    else holdWheel.cancel();
  };
  const onHover = (event: PointerEvent<HTMLDivElement>) => {
    if (tap && event.pointerType === "mouse") holdWheel.highlight(wedgeAt(g, event.clientX - cx, event.clientY - cy));
  };

  // Caption: above the ring, or below it when the ring sits at the top of the screen.
  const captionTop = cy - g.R1 - CAPTION >= MARGIN ? cy - g.R1 - CAPTION + 4 : cy + g.R1 + 12;

  return (
    <div
      ref={menu}
      role="menu"
      tabIndex={-1}
      aria-label={spec.title}
      aria-activedescendant={hl === null ? undefined : `${idBase}-${hl}`}
      className="hold-wheel fixed inset-0 z-[210] select-none outline-none [-webkit-touch-callout:none]"
      style={{ pointerEvents: tap && present ? "auto" : "none" }}
      onPointerDown={onTapDown}
      onPointerMove={onHover}
      onContextMenu={(event) => event.preventDefault()}
    >
      <motion.div
        aria-hidden
        className="absolute inset-0 bg-[rgb(0_0_0/0.3)]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: { duration: 0.16 } }}
        exit={{ opacity: 0, transition: { duration: 0.16 } }}
      />
      <motion.div
        className="absolute"
        // Grows out of the hub.
        style={{ left: cx - g.R, top: cy - g.R, width: 2 * g.R, height: H, transformOrigin: `${g.R}px ${g.R}px` }}
        variants={ringVariants}
        custom={reduced}
        initial="hidden"
        animate="shown"
        exit="gone"
      >
        {/* The glass disc (half or whole) behind the wedges. */}
        <div
          className="glass-strong absolute"
          style={{
            left: g.R - g.R1 - 6,
            top: g.R - g.R1 - 6,
            width: 2 * (g.R1 + 6),
            height: g.full ? 2 * (g.R1 + 6) : g.R1 + 6 + 2,
            borderRadius: g.full ? "50%" : `${g.R1 + 6}px ${g.R1 + 6}px 0 0`,
          }}
        />
        <svg width={2 * g.R} height={H} viewBox={`0 0 ${2 * g.R} ${H}`} className="absolute inset-0 overflow-visible" aria-hidden>
          {spec.items.map((item, i) => {
            const a = angleOf(g, i);
            const push = hl === i && !reduced ? PUSH : 0;
            return (
              <path
                key={item.key}
                d={wedgePath(g, a)}
                className={hl === i ? "fill-accent" : item.active ? "fill-accent-soft" : "fill-fill-3"}
                style={{
                  transition: "fill 120ms ease-out, transform 160ms ease-out",
                  transform: `translate(${push * Math.cos((a * Math.PI) / 180)}px, ${-push * Math.sin((a * Math.PI) / 180)}px)`,
                }}
              />
            );
          })}
        </svg>
        {/* Icons and short names (HTML: the theme's font and icons). */}
        {spec.items.map((item, i) => {
          const on = hl === i;
          const [x, y] = pt((g.R0 + g.R1) / 2 + OUT + (on && !reduced ? PUSH : 0), angleOf(g, i));
          return (
            <span
              key={item.key}
              id={`${idBase}-${i}`}
              role="menuitem"
              aria-label={item.hint ? `${item.label}, ${item.hint}` : item.label}
              className={cn(
                "hold-wheel-glyph pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 leading-none [&_svg]:size-[22px] [&_svg]:shrink-0",
                on ? "text-accent-fg" : item.active ? "text-accent-text" : "text-label",
              )}
              style={{ left: x, top: y, transition: "left 160ms ease-out, top 160ms ease-out" }}
            >
              {item.icon}
              <span
                className={cn(
                  "truncate font-semibold",
                  small ? "text-[0.625rem] tracking-[-0.01em]" : "text-[0.6875rem]",
                  !on && "text-label",
                )}
                style={{ maxWidth: g.labelW }}
              >
                {item.short ?? item.label}
              </span>
            </span>
          );
        })}
        {/* Hub: under the finger, or on the trigger when the ring fits there. */}
        <div
          aria-hidden
          className="absolute flex items-center justify-center overflow-hidden rounded-[min(var(--r-button),50%)] bg-accent text-accent-fg shadow-[0_2px_10px_rgb(0_0_0/0.18),inset_0_1px_0_rgb(255_255_255/0.22)] [&_svg]:size-6"
          style={{ left: g.R - HUB, top: g.R - HUB, width: 2 * HUB, height: 2 * HUB }}
        >
          {lit ? lit.icon : tap ? <X strokeWidth={2.4} /> : spec.hub}
        </div>
      </motion.div>
      {/* Caption: what the lit wedge is (before one is lit: the wheel's title). */}
      <motion.div
        aria-hidden
        className="pointer-events-none absolute flex justify-center"
        style={{ left: Math.max(8, Math.min(window.innerWidth - 308, cx - 150)), width: 300, top: captionTop }}
        initial={{ opacity: 0, y: reduced ? 0 : 6 }}
        animate={{ opacity: 1, y: 0, transition: motionTokens.snappy }}
        exit={{ opacity: 0, transition: { duration: 0.12 } }}
      >
        <span className="glass-strong flex h-8 max-w-full items-center gap-1.5 rounded-button px-3.5 text-subhead text-label">
          {lit ? (
            <>
              <span className="truncate font-semibold">{lit.label}</span>
              {lit.hint && <span className="shrink-0 text-label-2">· {lit.hint}</span>}
            </>
          ) : (
            <span className="truncate font-semibold">{spec.title}</span>
          )}
        </span>
      </motion.div>
    </div>
  );
}
