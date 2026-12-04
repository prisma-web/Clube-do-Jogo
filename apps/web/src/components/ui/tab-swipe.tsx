"use client";

import { useCallback, useLayoutEffect, useRef, type HTMLAttributes, type ReactNode } from "react";
import { prefersReducedMotion } from "@/lib/motion";
import { isRestoringScroll, moveWithinPage, scrollBeforeUpdate } from "@/lib/scroll-restoration";
import { framesDuration, sampleSpring, spring } from "@/lib/spring";
import { FingerSpeed, OVERLAY, ownsFinger } from "@/lib/touch";
import { swallowNextClick } from "./hold-press";
import {
  TAB_SWIPE,
  entranceOffset,
  followFinger,
  lockDirection,
  shouldCommit,
  tabScrollTarget,
} from "./tab-swipe-gesture";

const NO_TAB_SWIPE = "data-no-tab-swipe";

export interface TabSwipeOptions<T extends string> {
  tabs: ReadonlyArray<T>;
  value: T;
  onChange: (next: T) => void;
  group?: string;
  enabled?: boolean;
}

interface Bar {
  el: HTMLElement;
  opts: TabSwipeOptions<string>;
}

interface Panel {
  el: HTMLElement;
  group: string;
  enabled: boolean;
}

const bars: Bar[] = [];
const panels: Panel[] = [];
let entrance: { group: string; value: string; dir: 1 | -1; at: number } | null = null;

const SETTLE = 0.36;
const LEAVE_MS = 110;
const LEAVE_PX = 48;
const FADE_MS = 200;
const ENTRANCE_LIMIT_MS = 900;

export const tabGroupOf = (o: { group?: string; tabs: ReadonlyArray<string> }) => o.group ?? o.tabs.join("|");

const shown = (el: HTMLElement) => el.isConnected && el.getClientRects().length > 0;

function panelOf(b: Bar): Panel | null {
  const g = tabGroupOf(b.opts);
  for (let i = panels.length - 1; i >= 0; i--) if (panels[i].group === g && panels[i].el.isConnected) return panels[i];
  return null;
}

function tightOf(b: Bar, p: Panel | null): Element | null {
  if (!p) return b.el.parentElement;
  let el: Element | null = b.el;
  while (el && !el.contains(p.el)) el = el.parentElement;
  return el;
}

const layerOf = (el: Element): Element => el.closest(OVERLAY) ?? el.closest("main") ?? document.body;

const depth = (el: Element) => {
  let n = 0;
  for (let x: Element | null = el; x; x = x.parentElement) n++;
  return n;
};

function ownedElsewhere(target: Element, root: Element): boolean {
  for (let el: Element | null = target; el && el !== root; el = el.parentElement) {
    if (el.hasAttribute(NO_TAB_SWIPE)) return true;
    const s = getComputedStyle(el);
    if (ownsFinger(el, s)) return true;
    if ((s.overflowX === "auto" || s.overflowX === "scroll") && el.scrollWidth > el.clientWidth + 1) return true;
  }
  return false;
}

function barFor(target: Element): { bar: Bar; panel: Panel | null; scope: Element } | null {
  const layers = document.querySelectorAll(OVERLAY);
  const top = layers.length ? layers[layers.length - 1] : null;
  if (top && !top.contains(target)) return null;
  let inner: { bar: Bar; panel: Panel | null; d: number } | null = null;
  let outer: { bar: Bar; panel: Panel | null; d: number } | null = null;
  for (const b of bars) {
    if (b.opts.enabled === false || b.opts.tabs.length < 2 || !shown(b.el)) continue;
    const p = panelOf(b);
    if (p && !p.enabled) continue;
    const tight = tightOf(b, p);
    const layer = layerOf(b.el);
    if (!tight || !layer.contains(target) || (top && layer !== top)) continue;
    const d = depth(tight);
    if (tight.contains(target)) {
      if (!inner || d >= inner.d) inner = { bar: b, panel: p, d };
    } else if (!outer || d < outer.d) outer = { bar: b, panel: p, d };
  }
  const hit = inner ?? outer;
  return hit && { bar: hit.bar, panel: hit.panel, scope: layerOf(hit.bar.el) };
}

interface Track {
  bar: Bar;
  el: HTMLElement | null;
  id: number;
  x0: number;
  y0: number;
  scrollY: number;
  locked: boolean;
  dx: number;
  speed: FingerSpeed;
}

let track: Track | null = null;
let running: Animation | null = null;

function place(el: HTMLElement | null, x: number, opacity: number) {
  if (!el) return;
  el.style.transform = x ? `translate3d(${x}px,0,0)` : "";
  el.style.opacity = opacity < 1 ? String(opacity) : "";
  if (!x && opacity >= 1) el.style.willChange = "";
}

const frame = (x: number, opacity: number): Keyframe => ({ transform: `translate3d(${x}px,0,0)`, opacity });

function stopRunning() {
  running?.cancel();
  running = null;
}

function play(el: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) {
  stopRunning();
  place(el, 0, 1);
  const animation = el.animate(frames, options);
  running = animation;
  return animation;
}

function glide(el: HTMLElement | null, x: number, opacity: number, velocity = 0) {
  stopRunning();
  if (!el) return;
  if (prefersReducedMotion() || !x) {
    if (opacity < 1) play(el, [frame(0, opacity), frame(0, 1)], { duration: FADE_MS, easing: "ease-out" });
    else place(el, 0, 1);
    return;
  }
  const xs = [...sampleSpring(spring(x, velocity, 0, SETTLE, { overshoot: false }), (value) => Math.abs(value) < 0.5), 0];
  play(
    el,
    xs.map((value) => frame(value, Math.min(1, opacity + (1 - opacity) * (1 - value / x)))),
    { duration: framesDuration(xs) },
  );
}

function leaveThen(el: HTMLElement | null, x: number, opacity: number, dir: 1 | -1, change: () => void) {
  if (!el) return change();
  const away = prefersReducedMotion() ? 0 : x - dir * LEAVE_PX;
  const leaving = play(el, [frame(x, opacity), frame(away, 0)], { duration: LEAVE_MS, easing: "ease-out", fill: "forwards" });
  requestAnimationFrame(() => window.setTimeout(change));
  window.setTimeout(() => {
    if (running === leaving) glide(el, 0, 0);
  }, ENTRANCE_LIMIT_MS);
}

function follow(t: Track, dx: number) {
  const o = t.bar.opts;
  return followFinger({
    dx,
    index: o.tabs.indexOf(o.value),
    count: o.tabs.length,
    width: t.el?.clientWidth || innerWidth,
    reduced: prefersReducedMotion(),
  });
}

function cancel() {
  const t = track;
  track = null;
  if (t?.locked) {
    const f = follow(t, t.dx);
    glide(t.el, f.x, f.opacity);
  }
}

function onStart(e: TouchEvent) {
  track = null;
  if (e.touches.length !== 1) return cancel();
  const touch = e.touches[0];
  const target = e.target instanceof Element ? e.target : null;
  if (!target || touch.clientX < TAB_SWIPE.edge || touch.clientX > innerWidth - TAB_SWIPE.edge) return;
  const hit = barFor(target);
  if (!hit || ownedElsewhere(target, hit.scope)) return;
  track = {
    bar: hit.bar,
    el: hit.panel?.el ?? null,
    id: touch.identifier,
    x0: touch.clientX,
    y0: touch.clientY,
    scrollY,
    locked: false,
    dx: 0,
    speed: new FingerSpeed(),
  };
}

function onMove(e: TouchEvent) {
  const t = track;
  if (!t) return;
  const touch = [...e.changedTouches].find((x) => x.identifier === t.id);
  if (!touch) return;
  if (e.defaultPrevented || e.touches.length !== 1) return cancel();
  const dx = touch.clientX - t.x0;
  const dy = touch.clientY - t.y0;
  if (!t.locked) {
    const lock = lockDirection(dx, dy, scrollY - t.scrollY);
    if (lock === "pending") return;
    if (lock === "abandon") {
      track = null;
      return;
    }
    const layers = document.querySelectorAll(OVERLAY);
    if (layers.length && !layers[layers.length - 1].contains(t.bar.el)) {
      track = null;
      return;
    }
    t.locked = true;
    stopRunning();
    if (t.el) t.el.style.willChange = "transform, opacity";
    t.x0 = touch.clientX - Math.sign(dx) * TAB_SWIPE.slop;
  }
  t.dx = touch.clientX - t.x0;
  t.speed.add(e.timeStamp, touch.clientX);
  const f = follow(t, t.dx);
  place(t.el, f.x, f.opacity);
}

function onEnd(e: TouchEvent) {
  const t = track;
  if (!t || ![...e.changedTouches].some((x) => x.identifier === t.id)) return;
  track = null;
  if (!t.locked) return;
  swallowNextClick();
  const dx = t.dx;
  const f = follow(t, dx);
  const width = t.el?.clientWidth || innerWidth;
  const go =
    e.type === "touchend" && shouldCommit({ dx, velocity: t.speed.at(e.timeStamp), width, can: f.can });
  if (!go) return glide(t.el, f.x, f.opacity);
  const o = t.bar.opts;
  const dir = dx < 0 ? 1 : -1;
  const next = o.tabs[o.tabs.indexOf(o.value) + dir];
  leaveThen(t.el, f.x, f.opacity, dir, () => {
    entrance = { group: tabGroupOf(o), value: next, dir, at: performance.now() };
    o.onChange(next);
  });
}

let listening = false;
function listen() {
  const on = bars.length > 0;
  if (on === listening) return;
  listening = on;
  const events: Array<[string, (e: TouchEvent) => void]> = [
    ["touchstart", onStart],
    ["touchmove", onMove],
    ["touchend", onEnd],
    ["touchcancel", onEnd],
  ];
  for (const [type, handler] of events) {
    if (on) document.addEventListener(type, handler as EventListener, { passive: true });
    else document.removeEventListener(type, handler as EventListener);
  }
}

const warned = new Set<string>();

export function useTabBar<T extends string>(opts: TabSwipeOptions<T>) {
  const bar = useRef<Bar | null>(null);
  const optsRef = useRef(opts);
  const group = tabGroupOf(opts);
  useLayoutEffect(() => {
    optsRef.current = opts;
    if (bar.current) bar.current.opts = opts as unknown as TabSwipeOptions<string>;
  });
  useLayoutEffect(() => {
    if (process.env.NODE_ENV === "production" || warned.has(group)) return;
    const id = setTimeout(() => {
      if (
        optsRef.current.enabled !== false &&
        bar.current?.el.isConnected &&
        !panels.some((p) => p.group === group && p.el.isConnected)
      ) {
        warned.add(group);
        console.warn(`TabBar "${group}" has no TabPanel: wrap the tabs' content in <TabPanel> (components/ui/tab-swipe.tsx).`);
      }
    }, 1500);
    return () => clearTimeout(id);
  }, [group]);
  return useCallback((el: HTMLElement | null) => {
    const b = bar.current;
    if (b) {
      const i = bars.indexOf(b);
      if (i >= 0) bars.splice(i, 1);
      if (track?.bar === b) track = null;
      bar.current = null;
    }
    if (el) {
      bar.current = { el, opts: optsRef.current as unknown as TabSwipeOptions<string> };
      bars.push(bar.current);
    }
    listen();
  }, []);
}

function placeTab(p: Panel, kept: Map<string, number>, previous: string, value: string, swiped: boolean) {
  const bar = bars.find((b) => tabGroupOf(b.opts) === p.group && shown(b.el));
  if (!bar || isRestoringScroll() || p.el.closest(OVERLAY)) return;
  const root = document.documentElement;
  const from = scrollBeforeUpdate();
  kept.set(previous, from);
  p.el.style.minHeight = "";
  const box = bar.el.getBoundingClientRect();
  const target = tabScrollTarget({
    from,
    barTop: box.top + scrollY,
    barBottom: box.bottom + scrollY,
    headerBottom: parseFloat(getComputedStyle(root).scrollPaddingTop) || 0,
    kept: kept.get(value),
    swiped,
  });
  const missing = target + root.clientHeight - root.scrollHeight;
  if (missing > 0) p.el.style.minHeight = `${Math.ceil(p.el.offsetHeight + missing)}px`;
  moveWithinPage(target);
}

export interface TabPanelOptions {
  tabs?: ReadonlyArray<string>;
  group?: string;
  value: string;
  enabled?: boolean;
}

export function useTabPanel({ tabs, group, value, enabled = true }: TabPanelOptions) {
  const g = group ?? (tabs ?? []).join("|");
  const panel = useRef<Panel | null>(null);
  const live = useRef({ g, enabled });
  useLayoutEffect(() => {
    live.current = { g, enabled };
    if (panel.current) {
      panel.current.group = g;
      panel.current.enabled = enabled;
    }
  });
  const ref = useCallback((el: HTMLElement | null) => {
    const p = panel.current;
    if (p) {
      const i = panels.indexOf(p);
      if (i >= 0) panels.splice(i, 1);
      if (track?.el === p.el) track.el = null;
      panel.current = null;
    }
    if (el) {
      panel.current = { el, group: live.current.g, enabled: live.current.enabled };
      panels.push(panel.current);
    }
  }, []);

  const keptScroll = useRef(new Map<string, number>());
  const shownValue = useRef(value);
  useLayoutEffect(() => {
    const p = panel.current;
    const e = entrance;
    const previous = shownValue.current;
    shownValue.current = value;
    if (p && previous !== value) placeTab(p, keptScroll.current, previous, value, e?.value === value && e.group === p.group);
    if (!p || !e || e.value !== value || e.group !== p.group) return;
    entrance = null;
    const el = p.el;
    if (performance.now() - e.at > ENTRANCE_LIMIT_MS) return glide(el, 0, 1);
    glide(el, prefersReducedMotion() ? 0 : entranceOffset(e.dir, el.clientWidth || innerWidth), 0);
  }, [value]);
  return ref;
}

export function tabIds(id: string, value: string) {
  return { tab: `${id}-tab-${value}`, panel: `${id}-panel` };
}

export function TabPanel({
  id,
  tabs,
  group,
  value,
  enabled,
  children,
  ...rest
}: TabPanelOptions & { id: string; children: ReactNode } & Omit<HTMLAttributes<HTMLDivElement>, "id" | "role">) {
  const ref = useTabPanel({ tabs, group, value, enabled });
  const ids = tabIds(id, value);
  return (
    <div ref={ref} id={ids.panel} role="tabpanel" aria-labelledby={ids.tab} {...rest}>
      {children}
    </div>
  );
}
