"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { GripVertical } from "lucide-react";
import { moveItem, slotAt } from "@clube-do-jogo/domain";
import { prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { vibrate } from "./hold-press";

export interface SortableMove {
  id: string;
  from: number;
  to: number;
}

export interface SortableHandleProps {
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  "data-no-ctx": true;
  "data-sortable-handle": true;
}

export interface UseSortable {
  order: readonly string[];
  draggingId: string | null;
  render: (fn: (id: string, index: number) => ReactNode, spacer?: "div" | "li") => ReactNode[];
  itemRef: (id: string) => (el: HTMLElement | null) => void;
  handle: (id: string) => SortableHandleProps;
  canMove: (id: string, dir: -1 | 1) => boolean;
  move: (id: string, dir: -1 | 1) => void;
}

interface Drag {
  id: string;
  el: HTMLElement;
  pointerId: number;
  y: number;
  startY: number;
  startCenter: number;
  ty: number;
  scroller: HTMLElement;
  view: { top: number; bottom: number };
  order: string[];
  centres: Map<string, number>;
  raf: number;
  cleanup: () => void;
}

interface Lifted {
  id: string;
  at: number;
  size: number;
}

const FLIP_MS = 260;
const SETTLE_MS = 240;
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const EDGE = 72;
const SPEED = 18;
const LIFT_SHADOW = "0 10px 30px rgb(0 0 0 / 0.22), 0 2px 6px rgb(0 0 0 / 0.1)";
const LIFT_STYLES = ["transition", "translate", "scale", "box-shadow", "border-radius", "background", "z-index", "will-change", "position", "top", "left", "width"];

const centre = (rect: DOMRect) => (rect.top + rect.bottom) / 2;

function scrollerOf(el: HTMLElement): HTMLElement {
  for (let parent = el.parentElement; parent; parent = parent.parentElement) {
    const overflow = getComputedStyle(parent).overflowY;
    if ((overflow === "auto" || overflow === "scroll") && parent.scrollHeight > parent.clientHeight) return parent;
  }
  return (document.scrollingElement ?? document.documentElement) as HTMLElement;
}

function viewportOf(scroller: HTMLElement) {
  const page = scroller === document.scrollingElement || scroller === document.documentElement;
  const rect = page ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
  let top = Math.max(0, rect.top);
  let bottom = Math.min(window.innerHeight, rect.bottom);
  const x = window.innerWidth / 2;
  const pinned = (y: number) =>
    document.elementsFromPoint(x, y).filter((el) => {
      const position = getComputedStyle(el).position;
      return position === "fixed" || position === "sticky";
    });
  for (const el of pinned(bottom - 2)) {
    const edge = el.getBoundingClientRect().top;
    if (edge > (top + bottom) / 2) bottom = Math.min(bottom, edge);
  }
  for (const el of pinned(top + 2)) {
    const edge = el.getBoundingClientRect().bottom;
    if (edge < (top + bottom) / 2) top = Math.max(top, edge);
  }
  return { top, bottom };
}

function lift(el: HTMLElement, on: boolean) {
  el.style.scale = on ? "1.03" : "1";
  el.style.boxShadow = on ? LIFT_SHADOW : "";
  if (on) {
    el.style.background = "var(--bg-2)";
    el.style.borderRadius = "12px";
  }
}

function clearLift(el: HTMLElement) {
  for (const property of LIFT_STYLES) el.style.removeProperty(property);
}

function settle(node: HTMLElement, visual: number, lifted: () => boolean) {
  node.style.transition = "none";
  node.style.zIndex = "20";
  node.style.translate = "0 0";
  lift(node, true);
  node.style.translate = `0 ${visual - centre(node.getBoundingClientRect())}px`;
  void node.offsetHeight;
  const ms = prefersReducedMotion() ? 0 : SETTLE_MS;
  node.style.transition = `translate ${ms}ms ${EASE}, scale ${ms}ms ${EASE}, box-shadow ${ms}ms ${EASE}`;
  node.style.translate = "0 0";
  lift(node, false);
  window.setTimeout(() => {
    if (!lifted()) clearLift(node);
  }, ms + 40);
}

export function useSortable({
  items,
  onCommit,
}: {
  items: readonly string[];
  onCommit: (next: string[], move: SortableMove) => void;
}): UseSortable {
  const [preview, setPreview] = useState<string[] | null>(null);
  const [lifted, setLifted] = useState<Lifted | null>(null);
  const shown = preview ?? items;
  const latest = useRef({ items, onCommit });
  useEffect(() => {
    latest.current = { items, onCommit };
  });

  const elements = useRef(new Map<string, HTMLElement>());
  const refs = useRef(new Map<string, (el: HTMLElement | null) => void>());
  const drag = useRef<Drag | null>(null);
  const before = useRef<Map<HTMLElement, DOMRect> | null>(null);
  const flips = useRef(new WeakMap<HTMLElement, Animation>());
  const focusAfter = useRef<string | null>(null);

  const connected = () => [...elements.current.values()].filter((el) => el.isConnected);
  const capture = () => {
    before.current = new Map(connected().map((el) => [el, el.getBoundingClientRect()]));
  };
  const measure = () => {
    const d = drag.current;
    if (!d) return;
    const scrollTop = d.scroller.scrollTop;
    d.centres = new Map();
    for (const [id, el] of elements.current) if (id !== d.id && el.isConnected) d.centres.set(id, centre(el.getBoundingClientRect()) + scrollTop);
  };
  const position = () => {
    const d = drag.current;
    if (!d) return;
    d.ty += d.startCenter + (d.y - d.startY) - centre(d.el.getBoundingClientRect());
    d.el.style.translate = `0 ${d.ty}px`;
  };
  const retarget = () => {
    const d = drag.current;
    if (!d) return;
    const others = d.order.filter((id) => id !== d.id);
    const index = slotAt(
      others.map((id) => d.centres.get(id) ?? Number.POSITIVE_INFINITY),
      d.y + d.scroller.scrollTop,
    );
    if (d.order.indexOf(d.id) === index) return;
    d.order = moveItem(d.order, d.order.indexOf(d.id), index);
    capture();
    setPreview(d.order);
    vibrate(4);
  };

  const signature = shown.join("\n");
  useLayoutEffect(() => {
    const first = before.current;
    before.current = null;
    const skip = drag.current?.el;
    const els = connected().filter((el) => el !== skip);
    for (const el of els) flips.current.get(el)?.cancel();
    if (drag.current) {
      measure();
      position();
    }
    if (first && !prefersReducedMotion()) {
      for (const el of els) {
        const was = first.get(el);
        if (!was) continue;
        const now = el.getBoundingClientRect();
        const dx = was.left - now.left;
        const dy = was.top - now.top;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
        flips.current.set(el, el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: FLIP_MS, easing: EASE }));
      }
    }
    if (focusAfter.current) {
      const el = elements.current.get(focusAfter.current);
      focusAfter.current = null;
      el?.querySelector<HTMLElement>("[data-sortable-handle]")?.focus({ preventScroll: true });
    }
  }, [signature]);

  const finish = (commit: boolean) => {
    const d = drag.current;
    if (!d) return;
    d.cleanup();
    const el = d.el;
    const visual = d.startCenter + (d.y - d.startY);
    const { items: now, onCommit: save } = latest.current;
    const known = new Set(now);
    const next = d.order.filter((id) => known.has(id));
    const changed = commit && next.join("\n") !== now.join("\n");
    capture();
    drag.current = null;
    for (const property of ["position", "top", "left", "width"]) el.style.removeProperty(property);
    flushSync(() => {
      if (changed) save(next, { id: d.id, from: now.indexOf(d.id), to: next.indexOf(d.id) });
      setPreview(null);
      setLifted(null);
    });
    before.current = null;
    document.documentElement.style.removeProperty("cursor");
    document.body.style.removeProperty("user-select");
    document.body.style.removeProperty("-webkit-user-select");
    const node = elements.current.get(d.id) ?? el;
    if (node !== el) clearLift(el);
    settle(node, visual, () => drag.current?.el === node);
    if (changed) vibrate(6);
  };

  const start = (id: string, event: ReactPointerEvent<HTMLElement>) => {
    if (drag.current || (event.pointerType === "mouse" && event.button !== 0)) return;
    const el = elements.current.get(id);
    const now = latest.current.items;
    if (!el || !now.includes(id)) return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
    }
    for (const other of connected()) flips.current.get(other)?.cancel();
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const marginTop = parseFloat(style.marginTop) || 0;
    const marginBottom = parseFloat(style.marginBottom) || 0;
    const scroller = scrollerOf(el);
    const onMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== d.pointerId) return;
      d.y = moveEvent.clientY;
      position();
      retarget();
    };
    const onUp = (upEvent: PointerEvent) => upEvent.pointerId === d.pointerId && finish(upEvent.type === "pointerup");
    const onKey = (keyEvent: globalThis.KeyboardEvent) => {
      if (keyEvent.key !== "Escape") return;
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      finish(false);
    };
    const onScroll = () => {
      position();
      retarget();
    };
    const reachedEnd = (dir: number) => {
      const rects = connected()
        .filter((other) => other !== el)
        .map((other) => other.getBoundingClientRect());
      if (!rects.length) return true;
      return dir > 0
        ? Math.max(...rects.map((rect) => rect.bottom)) <= d.view.bottom
        : Math.min(...rects.map((rect) => rect.top)) >= d.view.top;
    };
    const tick = () => {
      const view = d.view;
      const depth = d.y < view.top + EDGE ? d.y - (view.top + EDGE) : d.y > view.bottom - EDGE ? d.y - (view.bottom - EDGE) : 0;
      if (depth && !reachedEnd(Math.sign(depth))) {
        const step = Math.sign(depth) * Math.ceil(SPEED * Math.min(1, Math.abs(depth) / EDGE) ** 2);
        const was = d.scroller.scrollTop;
        d.scroller.scrollTop = was + step;
        if (d.scroller.scrollTop !== was) onScroll();
      }
      d.raf = requestAnimationFrame(tick);
    };
    const scrollTarget: EventTarget = scroller === document.scrollingElement ? window : scroller;
    const d: Drag = {
      id,
      el,
      pointerId: event.pointerId,
      y: event.clientY,
      startY: event.clientY,
      startCenter: centre(rect),
      ty: 0,
      scroller,
      view: viewportOf(scroller),
      order: [...now],
      centres: new Map(),
      raf: 0,
      cleanup: () => {
        cancelAnimationFrame(d.raf);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        window.removeEventListener("keydown", onKey, true);
        scrollTarget.removeEventListener("scroll", onScroll);
      },
    };
    drag.current = d;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKey, true);
    scrollTarget.addEventListener("scroll", onScroll, { passive: true });
    d.raf = requestAnimationFrame(tick);

    el.style.transition = prefersReducedMotion() ? "none" : `scale 160ms ${EASE}, box-shadow 160ms ${EASE}`;
    el.style.willChange = "translate";
    el.style.zIndex = "20";
    el.style.translate = "0 0";
    lift(el, true);
    const { offsetTop, offsetLeft, offsetWidth } = el;
    el.style.position = "absolute";
    el.style.top = `${offsetTop - marginTop}px`;
    el.style.left = `${offsetLeft - (parseFloat(style.marginLeft) || 0)}px`;
    el.style.width = `${offsetWidth}px`;
    document.documentElement.style.cursor = "grabbing";
    document.body.style.userSelect = "none";
    document.body.style.setProperty("-webkit-user-select", "none");
    flushSync(() => setLifted({ id, at: now.indexOf(id), size: rect.height + marginTop + marginBottom }));
    measure();
    position();
    vibrate(8);
  };

  const step = (id: string, dir: -1 | 1) => {
    const now = latest.current.items;
    const from = now.indexOf(id);
    const to = from + dir;
    return from < 0 || to < 0 || to >= now.length ? null : { next: moveItem(now, from, to), from, to };
  };
  const move = (id: string, dir: -1 | 1) => {
    const next = step(id, dir);
    if (!next || drag.current) return;
    capture();
    latest.current.onCommit(next.next, { id, from: next.from, to: next.to });
  };

  return {
    order: shown,
    draggingId: lifted?.id ?? null,
    render: (fn, spacer = "div") => {
      if (!lifted) return shown.map(fn);
      const out: ReactNode[] = shown.filter((id) => id !== lifted.id).map((id) => fn(id, shown.indexOf(id)));
      const Spacer = spacer;
      const at = shown.indexOf(lifted.id);
      if (at >= 0) out.splice(at, 0, <Spacer key="__sortable-spacer" aria-hidden style={{ height: lifted.size }} />);
      out.splice(Math.min(lifted.at, out.length), 0, fn(lifted.id, at));
      return out;
    },
    itemRef: (id) => {
      let ref = refs.current.get(id);
      if (!ref) {
        ref = (el: HTMLElement | null) => {
          if (el) elements.current.set(id, el);
          else if (!elements.current.get(id)?.isConnected) elements.current.delete(id);
        };
        refs.current.set(id, ref);
      }
      return ref;
    },
    handle: (id) => ({
      onPointerDown: (event) => start(id, event),
      onKeyDown: (event) => {
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        focusAfter.current = id;
        move(id, event.key === "ArrowUp" ? -1 : 1);
      },
      "data-no-ctx": true,
      "data-sortable-handle": true,
    }),
    canMove: (id, dir) => Boolean(step(id, dir)),
    move,
  };
}

export function Grip({ label, handle, className }: { label: string; handle: SortableHandleProps; className?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title="Arraste ou use ↑ ↓ para mover"
      {...handle}
      className={cn(
        "flex h-11 w-10 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded-control text-label-3 [-webkit-touch-callout:none] hover:text-label-2 focus-visible:outline-offset-[-2px] active:cursor-grabbing",
        className,
      )}
    >
      <GripVertical aria-hidden className="size-[18px]" />
    </button>
  );
}
