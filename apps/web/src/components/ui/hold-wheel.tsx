"use client";

import { AnimatePresence, motion, useIsPresent, type Variants } from "motion/react";
import { useEffect, useRef, useSyncExternalStore, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useBackDismiss } from "@/hooks/use-back-dismiss";
import { motionTokens, prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { centreOf, pickItem, restoreFocus, swallowNextClick, useHoldPress, vibrate, type HoldPressOptions, type QuickItem, type QuickMenu } from "./hold-press";

export type WheelItem = QuickItem;
export type WheelSpec = QuickMenu;

const SLACK = 25;
const BAND = 64;
const HUB = 30;
const GAP = 4;
const MARGIN = 8;
const PUSH = 6;
const OUT = 5;
const CAPTION = 48;
const PUSH_TRANSITION = "transform 160ms var(--ease-out-expo)";
const REACH = 64;

interface Geo {
  full: boolean;
  n: number;
  span: number;
  R0: number;
  R1: number;
  R: number;
  labelW: number;
}

function geometry(shape: QuickMenu["shape"], n: number): Geo {
  const full = shape === "full";
  const span = (full ? 360 : 180) / Math.max(1, n);
  const fit = window.innerWidth / 2 - MARGIN - PUSH - 2 - BAND / 2;
  const mid = Math.max(86, Math.min(136, fit, (76 * n) / (full ? 2 * Math.PI : Math.PI)));
  const R0 = mid - BAND / 2;
  const R1 = mid + BAND / 2;
  const chord = 2 * (mid + OUT) * Math.sin(((Math.min(span, 120) / 2) * Math.PI) / 180);
  return { full, n, span, R0, R1, R: R1 + PUSH + 2, labelW: Math.max(40, Math.min(84, chord - 4)) };
}

const angleOf = (g: Geo, i: number) => (g.full ? 90 - g.span * i : 180 - g.span * (i + 0.5));

function indexAt(g: Geo, a: number) {
  if (g.full) return ((Math.round((90 - a) / g.span) % g.n) + g.n) % g.n;
  return Math.min(g.n - 1, Math.max(0, Math.floor((180 - a) / g.span)));
}

function nearestWedge(g: Geo, dx: number, dy: number): number | null {
  const d = Math.hypot(dx, dy);
  if (d < HUB || d > g.R1 + REACH) return null;
  let a = (Math.atan2(-dy, dx) * 180) / Math.PI;
  if (!g.full && a < 0) {
    if (a > -SLACK) a = 0;
    else if (a < -180 + SLACK) a = 180;
    else return null;
  }
  return indexAt(g, a);
}

function aim(g: Geo, req: WheelRequest, x: number, y: number) {
  const { cx, cy } = hubOf(g, req.x, req.y);
  const reached = Math.min(1, Math.hypot(x - req.x, y - req.y) / g.R0);
  return nearestWedge(g, x - req.x - (cx - req.x) * reached, y - req.y - (cy - req.y) * reached);
}

function wedgeAt(g: Geo, dx: number, dy: number): number | null {
  const d = Math.hypot(dx, dy);
  if (d > g.R1 + 8 || d < g.R0 - 4 || (!g.full && dy > 4)) return null;
  const a = (Math.atan2(-dy, dx) * 180) / Math.PI;
  return indexAt(g, g.full ? a : Math.max(0, Math.min(180, a)));
}

function hubOf(g: Geo, x: number, y: number) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cx = vw < 2 * (g.R + MARGIN) ? vw / 2 : Math.max(g.R + MARGIN, Math.min(vw - g.R - MARGIN, x));
  const top = g.R + MARGIN + CAPTION;
  const cy = g.full ? Math.max(top, Math.min(vh - g.R - MARGIN, y)) : Math.max(top, y);
  return { cx, cy };
}

interface WheelRequest {
  spec: QuickMenu;
  mode: "drag" | "tap";
  x: number;
  y: number;
  returnFocus?: HTMLElement | null;
  keyboard?: boolean;
}

interface WheelState {
  req: WheelRequest | null;
  seq: number;
  level: number;
  hl: number | null;
  picked: boolean;
}

let state: WheelState = { req: null, seq: 0, level: 0, hl: null, picked: false };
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
let committing = 0;

function close(picked: boolean) {
  const req = state.req;
  if (!req) return;
  cancelAnimationFrame(committing);
  committing = 0;
  set({ req: null, picked });
  restoreFocus(req.returnFocus, ".hold-wheel");
}

export const holdWheel = {
  isOpen: () => state.req !== null,
  openAt(spec: QuickMenu, x: number, y: number, options: { returnFocus?: HTMLElement | null; keyboard?: boolean } = {}) {
    holdWheel.open({ spec, mode: "tap", x, y, ...options });
  },
  open(req: WheelRequest) {
    if (!req.spec.items.length) return;
    set({ req, seq: state.seq + 1, level: 0, hl: req.keyboard ? 0 : null, picked: false });
  },
  drag(x: number, y: number, slid: boolean) {
    const req = state.req;
    if (!req || !slid) return;
    holdWheel.highlight(aim(geometry(req.spec.shape, req.spec.items.length), req, x, y));
  },
  highlight(i: number | null) {
    if (i === state.hl) return;
    set({ hl: i });
    if (i !== null) vibrate(6);
  },
  commit(i: number | null = state.hl) {
    const req = state.req;
    if (!req || committing) return;
    const item = i === null ? undefined : req.spec.items[i];
    if (!item) return close(false);
    const { cx, cy } = hubOf(geometry(req.spec.shape, req.spec.items.length), req.x, req.y);
    vibrate(8);
    const step = pickItem(req.spec, item.key, (menu) =>
      holdWheel.openAt(menu, cx, cy, { returnFocus: req.returnFocus, keyboard: req.keyboard }),
    );
    if (step)
      return set({ req: { ...req, spec: step, mode: "tap", x: cx, y: cy }, level: state.level + 1, hl: req.keyboard ? 0 : null });
    set({ hl: i });
    close(true);
  },
  tapCommit(i: number) {
    if (!state.req || committing) return;
    set({ hl: i });
    committing = requestAnimationFrame(() => {
      committing = 0;
      holdWheel.commit(i);
    });
  },
  cancel: () => close(false),
  release(slid: boolean) {
    const req = state.req;
    if (!req) return;
    if (slid) return holdWheel.commit();
    if (req.mode !== "tap") set({ req: { ...req, mode: "tap" }, hl: null });
  },
};

export function useHoldWheel(spec: () => QuickMenu | null, options?: HoldPressOptions & { anchor?: "element" | "pointer" }) {
  const anchor = options?.anchor ?? "element";
  return useHoldPress(
    {
      isOpen: holdWheel.isOpen,
      open: ({ via, el, x, y }) => {
        const menu = spec();
        if (!menu?.items.length) return false;
        const at = anchor === "pointer" && via !== "key" ? { x, y } : centreOf(el);
        holdWheel.open({ spec: menu, mode: via === "hold" ? "drag" : "tap", ...at, returnFocus: via === "hold" ? null : el, keyboard: via === "key" });
        return true;
      },
      drag: holdWheel.drag,
      release: holdWheel.release,
      cancel: holdWheel.cancel,
    },
    options,
  );
}

function wedgePath(g: Geo, a: number) {
  const pt = (r: number, deg: number): [number, number] => [
    g.R + r * Math.cos((deg * Math.PI) / 180),
    g.R - r * Math.sin((deg * Math.PI) / 180),
  ];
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

const ringVariants: Variants = {
  hidden: (reduced: boolean) => (reduced ? { opacity: 0 } : { opacity: 0, transform: "scale(0.55) rotate(-14deg)" }),
  shown: { opacity: 1, transform: "scale(1) rotate(0deg)", transition: { ...motionTokens.open, opacity: { duration: 0.07, ease: "linear" } } },
  gone: ({ picked, reduced }: { picked: boolean; reduced: boolean }) =>
    reduced
      ? { opacity: 0, transition: { duration: 0.12 } }
      : picked
        ? { opacity: 0, transition: { duration: 0.15, ease: "easeOut" } }
        : { opacity: 0, transform: "scale(0.9) rotate(0deg)", transition: { duration: 0.12, ease: "easeOut" } },
};

export function HoldWheelLayer() {
  const s = useSyncExternalStore(subscribe, getState, getState);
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
  return createPortal(
    <AnimatePresence custom={{ picked: s.picked, reduced }}>
      {s.req && <Wheel key={s.seq} req={s.req} hl={s.hl} level={s.level} reduced={reduced} />}
    </AnimatePresence>,
    document.body,
  );
}

function Wheel({ req, hl, level, reduced }: { req: WheelRequest; hl: number | null; level: number; reduced: boolean }) {
  const present = useIsPresent();
  const menu = useRef<HTMLDivElement>(null);
  const { spec } = req;
  const g = geometry(spec.shape, spec.items.length);
  const { cx, cy } = hubOf(g, req.x, req.y);
  const tap = req.mode === "tap";
  const lit = hl === null ? null : (spec.items[hl] ?? null);
  const H = g.full ? 2 * g.R : g.R + HUB + 4;
  const pt = (r: number, a: number): [number, number] => [
    g.R + r * Math.cos((a * Math.PI) / 180),
    g.R - r * Math.sin((a * Math.PI) / 180),
  ];
  const small = g.labelW < 78;
  const idBase = `hold-wheel-${req.x | 0}-${req.y | 0}`;

  useEffect(() => {
    if (req.mode === "tap") menu.current?.focus({ preventScroll: true });
  }, [req.mode]);

  const onTapDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!tap) return;
    event.preventDefault();
    event.stopPropagation();
    swallowNextClick();
    if (committing) return;
    const i = wedgeAt(g, event.clientX - cx, event.clientY - cy);
    if (i !== null) holdWheel.tapCommit(i);
    else holdWheel.cancel();
  };
  const onHover = (event: PointerEvent<HTMLDivElement>) => {
    if (tap && event.pointerType === "mouse") holdWheel.highlight(wedgeAt(g, event.clientX - cx, event.clientY - cy));
  };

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
        style={{ left: cx - g.R, top: cy - g.R, width: 2 * g.R, height: H, transformOrigin: `${req.x - cx + g.R}px ${req.y - cy + g.R}px` }}
        variants={ringVariants}
        custom={reduced}
        initial="hidden"
        animate="shown"
        exit="gone"
      >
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
        <motion.div
          key={level}
          className="absolute inset-0"
          style={{ transformOrigin: `${g.R}px ${g.R}px` }}
          initial={level && !reduced ? { transform: "scale(0.86)" } : false}
          animate={{ transform: "scale(1)" }}
          transition={motionTokens.open}
        >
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
                    transition: PUSH_TRANSITION,
                    transform: `translate(${push * Math.cos((a * Math.PI) / 180)}px, ${-push * Math.sin((a * Math.PI) / 180)}px)`,
                  }}
                />
              );
            })}
          </svg>
          {spec.items.map((item, i) => {
            const on = hl === i;
            const angle = (angleOf(g, i) * Math.PI) / 180;
            const push = on && !reduced ? PUSH : 0;
            const [x, y] = pt((g.R0 + g.R1) / 2 + OUT * Math.abs(Math.sin(angle)), angleOf(g, i));
            return (
              <span
                key={item.key}
                id={`${idBase}-${i}`}
                role="menuitem"
                aria-label={item.hint ? `${item.label}, ${item.hint}` : item.label}
                className={cn(
                  "hold-wheel-glyph pointer-events-none absolute flex flex-col items-center gap-1 leading-none [&_svg]:size-[22px] [&_svg]:shrink-0",
                  on ? "text-accent-fg" : item.active ? "text-accent-text" : "text-label",
                )}
                style={{
                  left: x,
                  top: y,
                  transform: `translate(calc(-50% + ${push * Math.cos(angle)}px), calc(-50% - ${push * Math.sin(angle)}px))`,
                  transition: PUSH_TRANSITION,
                }}
              >
                {item.icon}
                <span
                  className={cn(
                    "truncate font-semibold leading-tight",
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
        </motion.div>
        <div
          aria-hidden
          className="absolute flex items-center justify-center overflow-hidden rounded-[min(var(--r-button),50%)] bg-accent text-accent-fg shadow-[0_2px_10px_rgb(0_0_0/0.18),inset_0_1px_0_rgb(255_255_255/0.22)] [&_svg]:size-6"
          style={{ left: g.R - HUB, top: g.R - HUB, width: 2 * HUB, height: 2 * HUB }}
        >
          {lit ? lit.icon : tap ? <X strokeWidth={2.4} /> : spec.hub}
        </div>
      </motion.div>
      <motion.div
        aria-hidden
        className="pointer-events-none absolute flex justify-center"
        style={{ left: Math.max(8, Math.min(window.innerWidth - 308, cx - 150)), width: 300, top: captionTop }}
        initial={{ opacity: 0, transform: `translateY(${reduced ? 0 : 6}px)` }}
        animate={{ opacity: 1, transform: "translateY(0px)", transition: motionTokens.open }}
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
