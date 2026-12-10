"use client";

import { AnimatePresence, motion, useIsPresent, type Variants } from "motion/react";
import { useEffect, useRef, useSyncExternalStore, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useBackDismiss } from "@/hooks/use-back-dismiss";
import { motionTokens, prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import {
  HOLD_WHEEL,
  holdWheelAim,
  holdWheelAngle,
  holdWheelGeometry,
  holdWheelHub,
  holdWheelWedgeAt,
  holdWheelWedgePath,
  type HoldWheelGeometry,
} from "@clube-do-jogo/domain";
import { centreOf, pickItem, restoreFocus, swallowNextClick, useHoldPress, vibrate, type HoldPressOptions, type QuickItem, type QuickMenu } from "./hold-press";

export type WheelItem = QuickItem;
export type WheelSpec = QuickMenu;

const PUSH_TRANSITION = "transform 160ms var(--ease-out-expo)";

const viewport = () => ({ width: window.innerWidth, height: window.innerHeight });
const geometry = (shape: QuickMenu["shape"], n: number) => holdWheelGeometry(shape, n, viewport());
const hubOf = (g: HoldWheelGeometry, x: number, y: number) => holdWheelHub(g, x, y, viewport());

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
    holdWheel.highlight(holdWheelAim(geometry(req.spec.shape, req.spec.items.length), req, x, y, viewport()));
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
  const H = g.full ? 2 * g.R : g.R + HOLD_WHEEL.HUB + 4;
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
    const i = holdWheelWedgeAt(g, event.clientX - cx, event.clientY - cy);
    if (i !== null) holdWheel.tapCommit(i);
    else holdWheel.cancel();
  };
  const onHover = (event: PointerEvent<HTMLDivElement>) => {
    if (tap && event.pointerType === "mouse") holdWheel.highlight(holdWheelWedgeAt(g, event.clientX - cx, event.clientY - cy));
  };

  const captionTop = cy - g.R1 - HOLD_WHEEL.CAPTION >= HOLD_WHEEL.MARGIN ? cy - g.R1 - HOLD_WHEEL.CAPTION + 4 : cy + g.R1 + 12;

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
              const a = holdWheelAngle(g, i);
              const push = hl === i && !reduced ? HOLD_WHEEL.PUSH : 0;
              return (
                <path
                  key={item.key}
                  d={holdWheelWedgePath(g, a)}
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
            const angle = (holdWheelAngle(g, i) * Math.PI) / 180;
            const push = on && !reduced ? HOLD_WHEEL.PUSH : 0;
            const [x, y] = pt((g.R0 + g.R1) / 2 + HOLD_WHEEL.OUT * Math.abs(Math.sin(angle)), holdWheelAngle(g, i));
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
          style={{ left: g.R - HOLD_WHEEL.HUB, top: g.R - HOLD_WHEEL.HUB, width: 2 * HOLD_WHEEL.HUB, height: 2 * HOLD_WHEEL.HUB }}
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
