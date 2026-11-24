"use client";

/**
 * Lista de atalhos (hold list): the hold menu for anywhere on the screen. Hold a tab (or a cover) and a short
 * glass list opens beside the finger; slide up or down and let go on an option. Only the vertical position counts:
 * the row level with the finger is lit (generous: a finger a little above or below the list lights the nearest
 * end row), so it works the same at a screen edge, where a wheel has no room to slide. A shortcut, never the only
 * way: the element's tap still does what it always did.
 *
 * - **Hold, slide, release** (touch): opens above the finger (above the tab bar for a tab), centred on it and
 *   clamped inside the screen; nothing is lit until the finger slides; release on a row picks it, release well
 *   away from the list cancels. A hold released without sliding leaves the list open as a menu (tap a row; tap
 *   outside to cancel). The press rules (scrolling never opens it) are `useHoldPress` (ui/hold-press.ts).
 * - **Right-click, the menu key / Shift+F10, a "…" button**: opens as a context menu at the pointer or under the
 *   element. Keys: ↑ ↓ Home End, Enter, 1–9, ← / Backspace (back a step), Esc.
 * - **Short by design**: at most `MAX_ROWS` rows show (the finger never travels far); more rows scroll, and while
 *   dragging, holding the finger at the list's top or bottom edge scrolls it.
 * - **Steps**: a pick's `next(menu)` swaps the rows in place (the list keeps its spot) and adds a "Voltar" row on
 *   top, e.g. Status → the six statuses.
 * Back / Esc closes it (`useBackDismiss`); Reduce Motion: a plain fade. One list at a time, in a tiny module store;
 * `<HoldListLayer />` (mounted once, by the shell) draws it.
 */
import { AnimatePresence, motion, useIsPresent, type Variants } from "motion/react";
import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronLeft } from "lucide-react";
import { useBackDismiss } from "@/hooks/use-back-dismiss";
import { motionTokens, prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { restoreFocus, swallowNextClick, useHoldPress, vibrate, type HoldPressOptions, type QuickItem, type QuickMenu } from "./hold-press";

// ───────────────────────── geometry ─────────────────────────

/** Row height: a finger-sized target (44 pt). */
const ROW = 44;
/** At most this many rows show at once: the finger never has to travel far. */
const MAX_ROWS = 6;
const TITLE = 30;
const PAD = 6;
const WIDTH = 256;
const MARGIN = 8;
/** Between the finger (or the tab) and the list. */
const GAP = 14;
/** A finger this far above or below the list still lights its nearest end row; further away = none. */
const SLOP_Y = 36;
/** Dragging inside this band at the rows' top or bottom edge scrolls a long list. */
const EDGE = 30;
const BACK = "__back";

type Placement = "above" | "menu";

interface ListRequest {
  /** The steps: the last one shows. */
  stack: QuickMenu[];
  mode: "drag" | "tap";
  /** What it opens from (viewport px; a point is a zero-size box). */
  anchor: { left: number; top: number; right: number; bottom: number };
  /** `above`: centred above the anchor (a hold); `menu`: under it, like a context menu (flips when it must). */
  placement: Placement;
  returnFocus?: HTMLElement | null;
  /** Opened from the keyboard: the first row is lit. */
  keyboard?: boolean;
}

interface ListState {
  req: ListRequest | null;
  seq: number;
  hl: number | null;
  picked: boolean;
}

/** The rows of the current step (with "Voltar" on top after the first). */
function rowsOf(req: ListRequest): QuickItem[] {
  const menu = req.stack[req.stack.length - 1];
  if (req.stack.length < 2) return menu.items;
  return [{ key: BACK, label: "Voltar", hint: req.stack[req.stack.length - 2].title, icon: <ChevronLeft aria-hidden /> }, ...menu.items];
}

function heightOf(rows: number) {
  return TITLE + Math.min(rows, MAX_ROWS) * ROW + 2 * PAD + (rows > MAX_ROWS ? ROW / 2 : 0);
}

/** Where the list goes, inside the screen. */
function boxOf(req: ListRequest, rows: number) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(WIDTH, vw - 2 * MARGIN);
  const height = Math.min(heightOf(rows), vh - 2 * MARGIN);
  const { anchor } = req;
  const clampX = (x: number) => Math.max(MARGIN, Math.min(vw - MARGIN - width, x));
  if (req.placement === "above") {
    const left = clampX((anchor.left + anchor.right) / 2 - width / 2);
    const fitsAbove = anchor.top - GAP - height >= MARGIN;
    const top = fitsAbove ? anchor.top - GAP - height : Math.min(vh - MARGIN - height, anchor.bottom + GAP);
    return { left, top, width, height, origin: fitsAbove ? "bottom" : "top" };
  }
  const left = anchor.left + width <= vw - MARGIN ? anchor.left : clampX(anchor.right - width);
  const fitsBelow = anchor.bottom + 4 + height <= vh - MARGIN;
  const top = fitsBelow ? anchor.bottom + 4 : Math.max(MARGIN, anchor.top - 4 - height);
  return { left: clampX(left), top, width, height, origin: fitsBelow ? "top" : "bottom" };
}

// ───────────────────────── store ─────────────────────────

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
let committing = 0;
/** The drawn rows (for the finger's row and the edge scroll). */
let rowsEl: HTMLElement | null = null;
/** Where the finger is while dragging. */
let finger: { y: number; slid: boolean } | null = null;

function close(picked: boolean) {
  const req = state.req;
  if (!req) return;
  cancelAnimationFrame(committing);
  committing = 0;
  finger = null;
  set({ req: null, picked });
  restoreFocus(req.returnFocus, ".hold-list");
}

/** The row level with the finger (only the height counts); null = too far above or below. */
function rowAt(y: number): number | null {
  const req = state.req;
  if (!req || !rowsEl) return null;
  const n = rowsOf(req).length;
  const box = rowsEl.getBoundingClientRect();
  if (y < box.top - SLOP_Y || y > box.bottom + SLOP_Y) return null;
  const inside = Math.max(box.top, Math.min(box.bottom - 1, y));
  return Math.max(0, Math.min(n - 1, Math.floor((inside - box.top + rowsEl.scrollTop) / ROW)));
}

export const holdList = {
  isOpen: () => state.req !== null,
  open(req: Omit<ListRequest, "stack"> & { menu: QuickMenu }) {
    const { menu, ...rest } = req;
    if (!menu.items.length) return;
    finger = null;
    set({ req: { ...rest, stack: [menu] }, seq: state.seq + 1, hl: req.keyboard ? 0 : null, picked: false });
  },
  /** Opens as a menu under an element (a "…" button) or at a point. */
  openFrom(menu: QuickMenu, from: HTMLElement | { x: number; y: number }, options: { keyboard?: boolean } = {}) {
    const anchor =
      from instanceof HTMLElement ? from.getBoundingClientRect() : { left: from.x, right: from.x, top: from.y, bottom: from.y };
    holdList.open({
      menu,
      mode: "tap",
      placement: "menu",
      anchor: { left: anchor.left, right: anchor.right, top: anchor.top, bottom: anchor.bottom },
      returnFocus: from instanceof HTMLElement ? from : null,
      keyboard: options.keyboard,
    });
  },
  /** Drag mode: the finger is at y; nothing is lit until it slid. */
  drag(_x: number, y: number, slid: boolean) {
    if (!state.req) return;
    finger = { y, slid };
    if (slid) holdList.highlight(rowAt(y));
  },
  highlight(i: number | null) {
    if (i === state.hl) return;
    set({ hl: i });
    if (i !== null) vibrate(6);
  },
  /** Commits row `i` (default: the lit one; nothing lit = cancel). */
  commit(i: number | null = state.hl) {
    const req = state.req;
    if (!req || committing) return;
    const item = i === null ? undefined : rowsOf(req)[i];
    if (!item) return close(false);
    vibrate(8);
    if (item.key === BACK) return holdList.back();
    let next: QuickMenu | null = null;
    let sync = true;
    const menu = req.stack[req.stack.length - 1];
    menu.onPick(item.key, (follow) => {
      if (sync) next = follow;
      // A step whose data had to load: the list opens again where it was, as a menu.
      else if (follow.items.length) holdList.open({ ...req, menu: follow, mode: "tap" });
    });
    sync = false;
    const step = next as QuickMenu | null;
    if (step?.items.length) {
      // A follow-up step: the rows change in place, now tapped like a menu.
      finger = null;
      set({ req: { ...req, stack: [...req.stack, step], mode: "tap" }, hl: req.keyboard ? 1 : null });
      return;
    }
    set({ hl: i });
    close(true);
  },
  /** Back one step (the "Voltar" row, ←, Backspace). */
  back() {
    const req = state.req;
    if (!req || req.stack.length < 2) return;
    set({ req: { ...req, stack: req.stack.slice(0, -1), mode: "tap" }, hl: req.keyboard ? 0 : null });
  },
  /** Tap mode: light the row up (painted once), then commit. */
  tapCommit(i: number) {
    if (!state.req || committing) return;
    set({ hl: i });
    committing = requestAnimationFrame(() => {
      committing = 0;
      holdList.commit(i);
    });
  },
  cancel: () => close(false),
  /** The finger lifted: a slide picks the lit row; a plain hold leaves the list open as a menu. */
  release(slid: boolean) {
    const req = state.req;
    if (!req) return;
    finger = null;
    if (slid) return holdList.commit();
    if (req.mode !== "tap") set({ req: { ...req, mode: "tap" }, hl: null });
  },
};

/** Trigger props for a list on an element (spread them, with `holdTriggerClass`). `spec` is read on open. */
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

/** Opens a list for a press (`useHoldPress`'s request): above the finger or the element, or as a context menu. */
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
    placement: via === "hold" ? "above" : "menu",
    anchor: box,
    returnFocus: via === "hold" ? null : el,
    keyboard: via === "key",
  });
  return true;
}

// ───────────────────────── the list ─────────────────────────

const panelVariants: Variants = {
  hidden: (reduced: boolean) => (reduced ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: 6 }),
  shown: { opacity: 1, scale: 1, y: 0, transition: { ...motionTokens.snappy, opacity: { duration: 0.1 } } },
  gone: ({ picked, reduced }: { picked: boolean; reduced: boolean }) =>
    reduced || picked
      ? { opacity: 0, transition: { duration: 0.14, ease: "easeOut" } }
      : { opacity: 0, scale: 0.94, transition: { duration: 0.13, ease: "easeOut" } },
};

/** Mount once (the shell does): draws whichever list is open. */
export function HoldListLayer() {
  const s = useSyncExternalStore(subscribe, getState, getState);
  useBackDismiss(Boolean(s.req), holdList.cancel);
  useEffect(() => {
    if (!s.req) return;
    const n = rowsOf(s.req).length;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      let handled = true;
      const digit = /^[1-9]$/.test(event.key) ? Number(event.key) - 1 : -1;
      const offset = s.req && s.req.stack.length > 1 ? 1 : 0;
      if (event.key === "Escape" || event.key === "Tab") holdList.cancel();
      else if (event.key === "Enter" || event.key === " ") holdList.commit();
      else if (event.key === "ArrowDown") holdList.highlight(((state.hl ?? -1) + 1) % n);
      else if (event.key === "ArrowUp") holdList.highlight(((state.hl ?? n) - 1 + n) % n);
      else if (event.key === "Home") holdList.highlight(0);
      else if (event.key === "End") holdList.highlight(n - 1);
      else if ((event.key === "ArrowLeft" || event.key === "Backspace") && offset) holdList.back();
      else if (digit >= 0 && digit + offset < n) holdList.tapCommit(digit + offset);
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
      {s.req && <List key={s.seq} req={s.req} hl={s.hl} reduced={reduced} />}
    </AnimatePresence>,
    document.body,
  );
}

function List({ req, hl, reduced }: { req: ListRequest; hl: number | null; reduced: boolean }) {
  const present = useIsPresent();
  const menuRef = useRef<HTMLDivElement>(null);
  const rows = rowsOf(req);
  const menu = req.stack[req.stack.length - 1];
  const depth = req.stack.length;
  // Placed once per list (a step keeps the spot; its height may change).
  const [placed] = useState(() => boxOf(req, rows.length));
  const fresh = boxOf(req, rows.length);
  const box = {
    ...placed,
    height: fresh.height,
    top: placed.origin === "bottom" ? placed.top + placed.height - fresh.height : placed.top,
  };
  const tap = req.mode === "tap";
  const idBase = `hold-list-${req.anchor.left | 0}-${req.anchor.top | 0}`;

  useEffect(() => {
    if (req.mode === "tap") menuRef.current?.focus({ preventScroll: true });
  }, [req.mode, depth]);

  // The lit row stays in view (keys, edge scrolling).
  useEffect(() => {
    if (hl === null || !rowsEl) return;
    const top = hl * ROW;
    if (top < rowsEl.scrollTop) rowsEl.scrollTop = top;
    else if (top + ROW > rowsEl.scrollTop + rowsEl.clientHeight) rowsEl.scrollTop = top + ROW - rowsEl.clientHeight;
  }, [hl]);

  // Dragging at the rows' top or bottom edge scrolls a long list.
  useEffect(() => {
    if (req.mode !== "drag" || rows.length <= MAX_ROWS) return;
    let frame = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      if (!finger?.slid || !rowsEl) return;
      const b = rowsEl.getBoundingClientRect();
      const speed = finger.y < b.top + EDGE ? -1 : finger.y > b.bottom - EDGE ? 1 : 0;
      if (!speed) return;
      rowsEl.scrollTop += speed * 6;
      holdList.highlight(rowAt(finger.y));
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [req.mode, rows.length]);

  const onBackdrop = (event: PointerEvent<HTMLDivElement>) => {
    if (!tap || event.target !== event.currentTarget) return;
    event.preventDefault();
    // The list is gone before this tap's click: it must not reach what's underneath.
    swallowNextClick();
    holdList.cancel();
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      tabIndex={-1}
      aria-label={menu.title}
      aria-activedescendant={hl === null ? undefined : `${idBase}-${hl}`}
      className="hold-list fixed inset-0 z-[210] select-none outline-none [-webkit-touch-callout:none]"
      style={{ pointerEvents: tap && present ? "auto" : "none" }}
      onPointerDown={onBackdrop}
      onContextMenu={(event) => event.preventDefault()}
    >
      <motion.div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[rgb(0_0_0/0.22)]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: { duration: 0.14 } }}
        exit={{ opacity: 0, transition: { duration: 0.14 } }}
      />
      <motion.div
        className="glass-strong absolute flex flex-col overflow-hidden rounded-[calc(var(--r-control)+4px)] text-label"
        style={{ left: box.left, top: box.top, width: box.width, height: box.height, padding: PAD, transformOrigin: `50% ${box.origin === "bottom" ? "100%" : "0%"}` }}
        variants={panelVariants}
        custom={reduced}
        initial="hidden"
        animate="shown"
        exit="gone"
        transition={motionTokens.snappy}
      >
        <div aria-hidden className="flex shrink-0 items-center px-3 text-footnote font-semibold text-label-2" style={{ height: TITLE }}>
          <span className="truncate">{menu.title}</span>
        </div>
        <motion.div
          key={depth}
          ref={(el) => {
            rowsEl = el;
            // A list still leaving must not clear the one that replaced it.
            return () => {
              if (rowsEl === el) rowsEl = null;
            };
          }}
          className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain"
          initial={depth > 1 && !reduced ? { opacity: 0, x: 18 } : false}
          animate={{ opacity: 1, x: 0, transition: motionTokens.snappyFast }}
        >
          {rows.map((item, i) => {
            const lit = hl === i;
            return (
              <button
                key={item.key}
                id={`${idBase}-${i}`}
                type="button"
                role="menuitem"
                tabIndex={-1}
                aria-label={item.hint ? `${item.label}, ${item.hint}` : item.label}
                onClick={() => tap && holdList.tapCommit(i)}
                onPointerMove={(event) => tap && event.pointerType === "mouse" && holdList.highlight(i)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-control px-3 text-left text-body outline-none transition-[background-color,color,transform,box-shadow] duration-150 [&_svg]:size-5 [&_svg]:shrink-0",
                  lit
                    ? "relative z-10 bg-accent text-accent-fg shadow-[0_2px_10px_rgb(0_0_0/0.18)] motion-safe:scale-[1.04]"
                    : item.active
                      ? "text-accent-text"
                      : "text-label",
                  item.key === BACK && !lit && "text-label-2",
                )}
                style={{ height: ROW }}
              >
                <span className="grid size-6 shrink-0 place-items-center">{item.icon}</span>
                <span className={cn("min-w-0 flex-1 truncate", (lit || item.active) && "font-semibold")}>{item.label}</span>
                {item.active && !lit && <Check aria-hidden className="!size-4" />}
                {item.hint && item.key !== BACK && (
                  <span className={cn("shrink-0 text-footnote", lit ? "text-accent-fg/80" : "text-label-2")}>{item.hint}</span>
                )}
              </button>
            );
          })}
        </motion.div>
      </motion.div>
    </div>
  );
}
