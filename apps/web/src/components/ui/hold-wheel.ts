"use client";

import { useSyncExternalStore } from "react";
import { holdWheelAim, holdWheelGeometry, holdWheelHub, type HoldWheelGeometry } from "@clube-do-jogo/domain";
import { centreOf, pickItem, restoreFocus, useHoldPress, vibrate, type HoldPressOptions, type QuickItem, type QuickMenu } from "./hold-press";

export type WheelItem = QuickItem;
export type WheelSpec = QuickMenu;

const viewport = () => ({ width: window.innerWidth, height: window.innerHeight });
export const geometry = (shape: QuickMenu["shape"], n: number) => holdWheelGeometry(shape, n, viewport());
export const hubOf = (g: HoldWheelGeometry, x: number, y: number) => holdWheelHub(g, x, y, viewport());

export interface WheelRequest {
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
export const useHoldWheelState = () => useSyncExternalStore(subscribe, getState, getState);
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
  highlighted: () => state.hl,
  committing: () => committing !== 0,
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
