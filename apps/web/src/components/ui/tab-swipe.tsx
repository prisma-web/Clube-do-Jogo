"use client";

import { useEffect, useLayoutEffect, useRef, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";
import { prefersReducedMotion } from "@/lib/motion";
import { isRestoringScroll, moveWithinPage, scrollBeforeUpdate } from "@/lib/scroll-restoration";
import { OVERLAY, ownsFinger } from "@/lib/touch";
import { swallowNextClick } from "./hold-press";
import { swipeAxis, swipeOffset, swipeTarget, tabStartScroll, type SwipeAxis } from "./tab-swipe-gesture";

const NO_TAB_SWIPE = "data-no-tab-swipe";
const PAGER = "data-tab-pager";
const EDGE = 20;
const ENTER_MS = 200;
const SETTLE_MS = 180;
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const PAGER_STYLE: CSSProperties = { overflow: "clip", touchAction: "pan-y pinch-zoom" };

export function tabIds(id: string, value: string) {
  return { tab: `${id}-tab-${value}`, panel: `${id}-panel` };
}

function ownedElsewhere(target: Element, root: Element): boolean {
  for (let el: Element | null = target; el && el !== root; el = el.parentElement) {
    if (el.hasAttribute(NO_TAB_SWIPE) || el.hasAttribute(PAGER)) return true;
    const style = getComputedStyle(el);
    if (ownsFinger(el, style)) return true;
    if ((style.overflowX === "auto" || style.overflowX === "scroll") && el.scrollWidth > el.clientWidth + 1) return true;
  }
  return false;
}

function startNewTabAtTop(panel: HTMLElement, tabId: string) {
  if (isRestoringScroll() || panel.closest(OVERLAY)) return;
  const bar = document.getElementById(tabId)?.closest('[role="tablist"]');
  if (!bar) return;
  moveWithinPage(
    tabStartScroll({
      from: scrollBeforeUpdate(),
      barTop: bar.getBoundingClientRect().top + window.scrollY,
      headerBottom: parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0,
    }),
  );
}

function settleBack(el: HTMLElement | null) {
  if (!el) return;
  const from = el.style.transform;
  el.style.transform = "";
  if (from && !prefersReducedMotion()) el.animate([{ transform: from }, { transform: "none" }], { duration: SETTLE_MS, easing: EASE });
}

export function TabPanel<T extends string>({
  id,
  tabs,
  value,
  onChange,
  children,
  className,
  style,
  ...rest
}: {
  id: string;
  tabs: ReadonlyArray<T>;
  value: T;
  onChange: (next: T) => void;
  children: (tab: T) => ReactNode;
} & Omit<HTMLAttributes<HTMLDivElement>, "id" | "role" | "children" | "onChange">) {
  const index = Math.max(0, tabs.indexOf(value));
  const pager = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const live = useRef({ tabs, index, onChange });
  const shown = useRef({ value, index });
  const swipedToward = useRef(0);
  useLayoutEffect(() => {
    live.current = { tabs, index, onChange };
  });

  useLayoutEffect(() => {
    const before = shown.current;
    if (before.value === value) return;
    shown.current = { value, index };
    const el = panel.current;
    if (!el) return;
    startNewTabAtTop(el, tabIds(id, value).tab);
    const direction = swipedToward.current || Math.sign(index - before.index);
    swipedToward.current = 0;
    if (!direction || prefersReducedMotion()) return;
    el.animate([{ transform: `translateX(${direction * 32}px)`, opacity: 0.3 }, { transform: "none", opacity: 1 }], {
      duration: ENTER_MS,
      easing: EASE,
    });
  }, [value, index, id]);

  useEffect(() => {
    const root = pager.current;
    if (!root) return;
    let drag: { x: number; y: number; at: number; axis: SwipeAxis; dx: number } | null = null;
    const cancel = () => {
      if (drag?.axis === "x") settleBack(panel.current);
      drag = null;
    };
    const start = (event: TouchEvent) => {
      drag = null;
      const touch = event.touches[0];
      if (event.touches.length !== 1 || !touch || live.current.tabs.length < 2) return;
      if (touch.clientX < EDGE || touch.clientX > window.innerWidth - EDGE) return;
      if (event.target instanceof Element && ownedElsewhere(event.target, root)) return;
      drag = { x: touch.clientX, y: touch.clientY, at: event.timeStamp, axis: null, dx: 0 };
    };
    const move = (event: TouchEvent) => {
      if (!drag) return;
      const touch = event.touches[0];
      if (event.touches.length !== 1 || !touch) return cancel();
      const dx = touch.clientX - drag.x;
      drag.axis ??= swipeAxis(dx, touch.clientY - drag.y);
      if (drag.axis === "y") drag = null;
      if (drag?.axis !== "x") return;
      drag.dx = dx;
      const el = panel.current;
      if (el) el.style.transform = `translateX(${swipeOffset(dx, live.current.index, live.current.tabs.length)}px)`;
    };
    const end = (event: TouchEvent) => {
      const done = drag;
      drag = null;
      if (done?.axis !== "x") return;
      swallowNextClick();
      const { tabs: list, index: at, onChange: change } = live.current;
      const next = swipeTarget({ dx: done.dx, ms: event.timeStamp - done.at, width: root.clientWidth, index: at, count: list.length });
      const el = panel.current;
      if (next === null) return settleBack(el);
      swipedToward.current = next > at ? 1 : -1;
      change(list[next]);
      requestAnimationFrame(() => {
        if (el?.isConnected) settleBack(el);
      });
    };
    root.addEventListener("touchstart", start, { passive: true });
    root.addEventListener("touchmove", move, { passive: true });
    root.addEventListener("touchend", end);
    root.addEventListener("touchcancel", cancel);
    return () => {
      root.removeEventListener("touchstart", start);
      root.removeEventListener("touchmove", move);
      root.removeEventListener("touchend", end);
      root.removeEventListener("touchcancel", cancel);
    };
  }, []);

  const ids = tabIds(id, value);
  return (
    <div ref={pager} {...{ [PAGER]: "" }} style={PAGER_STYLE}>
      <div key={value} ref={panel} id={ids.panel} role="tabpanel" aria-labelledby={ids.tab} {...rest} className={className} style={style}>
        {children(value)}
      </div>
    </div>
  );
}
