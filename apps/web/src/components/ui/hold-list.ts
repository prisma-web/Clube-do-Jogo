"use client";

import { createElement, useSyncExternalStore } from "react";
import { ChevronLeft } from "lucide-react";
import { pickItem, restoreFocus, useHoldPress, vibrate, type HoldPressOptions, type QuickItem, type QuickMenu } from "./hold-press";

export const ROW = 44;
export const MAX_ROWS = 6;
export const TITLE = 30;
export const PAD = 6;
const WIDTH = 256;
const MARGIN = 8;
const GAP = 10;
const SLOP_Y = 36;
export const EDGE = 30;
export const BACK = "__back";

export interface ListRequest {
  stack: QuickMenu[];
  mode: "drag" | "tap";
  anchor: { left: number; top: number; right: number; bottom: number };
  returnFocus?: HTMLElement | null;
  keyboard?: boolean;
}

interface ListState {
  req: ListRequest | null;
  seq: number;
  hl: number | null;
  picked: boolean;
}

export function rowsOf(req: ListRequest): QuickItem[] {
  const menu = req.stack[req.stack.length - 1];
  if (req.stack.length < 2) return menu.items;
  return [{ key: BACK, label: "Voltar", hint: req.stack[req.stack.length - 2].title, icon: createElement(ChevronLeft, { "aria-hidden": true }) }, ...menu.items];
}

function heightOf(rows: number) {
  return TITLE + Math.min(rows, MAX_ROWS) * ROW + 2 * PAD + (rows > MAX_ROWS ? ROW / 2 : 0);
}

export function boxOf(req: ListRequest, rows: number) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(WIDTH, vw - 2 * MARGIN);
  const height = Math.min(heightOf(rows), vh - 2 * MARGIN);
  const { anchor } = req;
  const left = Math.max(MARGIN, Math.min(vw - MARGIN - width, (anchor.left + anchor.right) / 2 - width / 2));
  const fitsAbove = anchor.top - GAP - height >= MARGIN;
  const top = fitsAbove ? anchor.top - GAP - height : Math.max(MARGIN, Math.min(vh - MARGIN - height, anchor.bottom + GAP));
  return { left, top, width, height, origin: fitsAbove ? "bottom" : "top" };
}

let state: ListState = { req: null, seq: 0, hl: null, picked: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<ListState>) => {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
};
const subscribe = (callback: () => void) => {
  listeners.add(callback);
  return () => void listeners.delete(callback);
};
const getState = () => state;
export const useHoldListState = () => useSyncExternalStore(subscribe, getState, getState);
let committing = 0;
export const held: { rows: HTMLElement | null; finger: { y: number; slid: boolean } | null } = { rows: null, finger: null };

function close(picked: boolean) {
  const req = state.req;
  if (!req) return;
  cancelAnimationFrame(committing);
  committing = 0;
  held.finger = null;
  set({ req: null, picked });
  restoreFocus(req.returnFocus, ".hold-list");
}

export function rowAt(y: number): number | null {
  const req = state.req;
  if (!req || !held.rows) return null;
  const n = rowsOf(req).length;
  const box = held.rows.getBoundingClientRect();
  if (y < box.top - SLOP_Y || y > box.bottom + SLOP_Y) return null;
  const inside = Math.max(box.top, Math.min(box.bottom - 1, y));
  return Math.max(0, Math.min(n - 1, Math.floor((inside - box.top + held.rows.scrollTop) / ROW)));
}

export const holdList = {
  isOpen: () => state.req !== null,
  highlighted: () => state.hl,
  open(req: Omit<ListRequest, "stack"> & { menu: QuickMenu }) {
    const { menu, ...rest } = req;
    if (!menu.items.length) return;
    held.finger = null;
    set({ req: { ...rest, stack: [menu] }, seq: state.seq + 1, hl: req.keyboard ? 0 : null, picked: false });
  },
  openFrom(menu: QuickMenu, from: HTMLElement | { x: number; y: number }, options: { keyboard?: boolean } = {}) {
    const anchor =
      from instanceof HTMLElement ? from.getBoundingClientRect() : { left: from.x, right: from.x, top: from.y, bottom: from.y };
    holdList.open({
      menu,
      mode: "tap",
      anchor: { left: anchor.left, right: anchor.right, top: anchor.top, bottom: anchor.bottom },
      returnFocus: from instanceof HTMLElement ? from : null,
      keyboard: options.keyboard,
    });
  },
  drag(_x: number, y: number, slid: boolean) {
    if (!state.req) return;
    held.finger = { y, slid };
    if (slid) holdList.highlight(rowAt(y));
  },
  highlight(i: number | null) {
    if (i === state.hl) return;
    set({ hl: i });
    if (i !== null) vibrate(6);
  },
  commit(i: number | null = state.hl) {
    const req = state.req;
    if (!req || committing) return;
    const item = i === null ? undefined : rowsOf(req)[i];
    if (!item) return close(false);
    vibrate(8);
    if (item.key === BACK) return holdList.back();
    const step = pickItem(req.stack[req.stack.length - 1], item.key, (menu) => holdList.open({ ...req, menu, mode: "tap" }));
    if (step) {
      held.finger = null;
      set({ req: { ...req, stack: [...req.stack, step], mode: "tap" }, hl: req.keyboard ? 1 : null });
      return;
    }
    set({ hl: i });
    close(true);
  },
  back() {
    const req = state.req;
    if (!req || req.stack.length < 2) return;
    set({ req: { ...req, stack: req.stack.slice(0, -1), mode: "tap" }, hl: req.keyboard ? 0 : null });
  },
  tapCommit(i: number) {
    if (!state.req || committing) return;
    set({ hl: i });
    committing = requestAnimationFrame(() => {
      committing = 0;
      holdList.commit(i);
    });
  },
  cancel: () => close(false),
  release(slid: boolean) {
    const req = state.req;
    if (!req) return;
    held.finger = null;
    if (slid) return holdList.commit();
    if (req.mode !== "tap") set({ req: { ...req, mode: "tap" }, hl: null });
  },
};

export function useHoldList(spec: () => QuickMenu | null, options?: HoldPressOptions & { anchor?: "element" | "pointer" }) {
  const anchor = options?.anchor ?? "element";
  return useHoldPress(
    {
      isOpen: holdList.isOpen,
      open: (request) => openListFor(spec(), request, anchor),
      drag: holdList.drag,
      release: holdList.release,
      cancel: holdList.cancel,
    },
    options,
  );
}

export function openListFor(
  menu: QuickMenu | null,
  { via, el, x, y }: { via: "hold" | "context" | "key"; el: HTMLElement; x: number; y: number },
  anchor: "element" | "pointer" = "element",
) {
  if (!menu?.items.length) return false;
  const r = el.getBoundingClientRect();
  const box =
    via === "context" || (via === "hold" && anchor === "pointer")
      ? { left: x, right: x, top: y, bottom: y }
      : { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
  holdList.open({
    menu,
    mode: via === "hold" ? "drag" : "tap",
    anchor: box,
    returnFocus: via === "hold" ? null : el,
    keyboard: via === "key",
  });
  return true;
}
