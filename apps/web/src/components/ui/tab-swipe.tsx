"use client";

import type { EmblaCarouselType } from "embla-carousel";
import useEmblaCarousel from "embla-carousel-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { prefersReducedMotion } from "@/lib/motion";
import { isRestoringScroll, moveWithinPage, scrollBeforeUpdate } from "@/lib/scroll-restoration";
import { OVERLAY, ownsFinger } from "@/lib/touch";
import { swallowNextClick } from "./hold-press";
import { tabScrollTarget } from "./tab-swipe-gesture";

const NO_TAB_SWIPE = "data-no-tab-swipe";
const PAGER = "data-tab-pager";
const EDGE = 20;
const VIEWPORT: CSSProperties = { overflow: "clip", touchAction: "pan-y pinch-zoom" };
const TRACK: CSSProperties = { display: "flex", alignItems: "flex-start" };
const SLIDE: CSSProperties = { flex: "0 0 100%", minWidth: 0 };

export interface TabSwipeOptions<T extends string> {
  tabs: ReadonlyArray<T>;
  value: T;
  onChange: (next: T) => void;
  group?: string;
  enabled?: boolean;
}

export type TabPosition = number | null;

interface Group {
  bar: { el: HTMLElement | null; opts: TabSwipeOptions<string> } | null;
  position: TabPosition;
  listeners: Set<() => void>;
}

const groups = new Map<string, Group>();

function groupFor(key: string): Group {
  let group = groups.get(key);
  if (!group) {
    group = { bar: null, position: null, listeners: new Set() };
    groups.set(key, group);
  }
  return group;
}

function release(key: string) {
  const group = groups.get(key);
  if (group && !group.bar && group.listeners.size === 0) groups.delete(key);
}

function publish(group: Group, position: TabPosition) {
  if (group.position === position) return;
  group.position = position;
  group.listeners.forEach((listener) => listener());
}

const SlideActive = createContext(true);

export function useTabSlideActive() {
  return useContext(SlideActive);
}

export const tabGroupOf = (o: { group?: string; tabs: ReadonlyArray<string> }) => o.group ?? o.tabs.join("|");

export function useTabBar<T extends string>(opts: TabSwipeOptions<T>) {
  const key = tabGroupOf(opts);
  const latest = useRef(opts);
  const el = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    latest.current = opts;
    const group = groupFor(key);
    group.bar = { el: el.current, opts: opts as unknown as TabSwipeOptions<string> };
  });
  useLayoutEffect(
    () => () => {
      const group = groups.get(key);
      if (group) group.bar = null;
      release(key);
    },
    [key],
  );
  return useCallback(
    (node: HTMLElement | null) => {
      el.current = node;
      const group = groupFor(key);
      group.bar = { el: node, opts: latest.current as unknown as TabSwipeOptions<string> };
    },
    [key],
  );
}

export function useTabPosition(group: string): TabPosition {
  return useSyncExternalStore(
    useCallback(
      (listener: () => void) => {
        const entry = groupFor(group);
        entry.listeners.add(listener);
        return () => {
          entry.listeners.delete(listener);
          release(group);
        };
      },
      [group],
    ),
    () => groups.get(group)?.position ?? null,
    () => null,
  );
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

function placeTab(group: Group, viewport: HTMLElement, kept: Map<string, number>, previous: string, value: string, swiped: boolean) {
  const bar = group.bar?.el;
  if (!bar?.isConnected || isRestoringScroll() || viewport.closest(OVERLAY)) return;
  const root = document.documentElement;
  const from = scrollBeforeUpdate();
  kept.set(previous, from);
  viewport.style.minHeight = "";
  const box = bar.getBoundingClientRect();
  const target = tabScrollTarget({
    from,
    barTop: box.top + scrollY,
    barBottom: box.bottom + scrollY,
    headerBottom: parseFloat(getComputedStyle(root).scrollPaddingTop) || 0,
    kept: kept.get(value),
    swiped,
  });
  const missing = target + root.clientHeight - root.scrollHeight;
  if (missing > 0) viewport.style.minHeight = `${Math.ceil(viewport.offsetHeight + missing)}px`;
  moveWithinPage(target);
}

function useActiveHeight(viewport: HTMLElement | null, active: HTMLElement | null) {
  useLayoutEffect(() => {
    if (!viewport || !active) return;
    const fit = () => {
      viewport.style.setProperty("height", `${active.offsetHeight}px`);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(active);
    return () => observer.disconnect();
  }, [viewport, active]);
}

export function tabIds(id: string, value: string) {
  return { tab: `${id}-tab-${value}`, panel: `${id}-panel` };
}

export function TabPanel<T extends string>({
  id,
  tabs,
  group,
  value,
  enabled = true,
  children,
  className,
  style,
  ...rest
}: {
  id: string;
  tabs: ReadonlyArray<T>;
  group?: string;
  value: T;
  enabled?: boolean;
  children: (tab: T) => ReactNode;
} & Omit<HTMLAttributes<HTMLDivElement>, "id" | "role" | "children">) {
  const key = group ?? tabs.join("|");
  const index = Math.max(0, tabs.indexOf(value));
  const live = useRef({ key, enabled, tabs, index });
  useLayoutEffect(() => {
    live.current = { key, enabled, tabs, index };
  });
  const [warm, setWarm] = useState(false);
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  const [active, setActive] = useState<HTMLDivElement | null>(null);
  const swiped = useRef(false);
  const watchDrag = useCallback((_: EmblaCarouselType, event: TouchEvent | MouseEvent) => {
    const bar = groups.get(live.current.key)?.bar;
    if (!live.current.enabled || bar?.opts.enabled === false || live.current.tabs.length < 2 || !("touches" in event)) return false;
    const touch = event.touches[0];
    const root = event.currentTarget;
    if (!touch || touch.clientX < EDGE || touch.clientX > innerWidth - EDGE) return false;
    return !(event.target instanceof Element && root instanceof Element && ownedElsewhere(event.target, root));
  }, []);
  const [emblaRef, embla] = useEmblaCarousel({ startIndex: index, watchDrag, watchFocus: false, duration: 22 });
  const attachViewport = useCallback(
    (node: HTMLDivElement | null) => {
      emblaRef(node);
      setViewport(node);
    },
    [emblaRef],
  );
  useActiveHeight(viewport, active);

  useEffect(() => {
    if (!embla) return;
    const entry = groupFor(key);
    let following = false;
    let moved = false;
    const follow = () => {
      moved = true;
      if (following) publish(entry, embla.scrollProgress() * (live.current.tabs.length - 1));
    };
    const down = () => {
      following = true;
      moved = false;
      setWarm(true);
    };
    const up = () => {
      if (moved) swallowNextClick();
    };
    const settle = () => {
      following = false;
      publish(entry, null);
    };
    const select = () => {
      const next = embla.selectedScrollSnap();
      const { tabs: list, index: shown } = live.current;
      if (next === shown || !list[next]) return;
      swiped.current = true;
      setWarm(true);
      groups.get(live.current.key)?.bar?.opts.onChange(list[next]);
    };
    embla.on("pointerDown", down).on("pointerUp", up).on("scroll", follow).on("settle", settle).on("select", select);
    return () => {
      embla.off("pointerDown", down).off("pointerUp", up).off("scroll", follow).off("settle", settle).off("select", select);
      publish(entry, null);
      release(key);
    };
  }, [embla, key]);

  const kept = useRef(new Map<string, number>());
  const shownValue = useRef<string>(value);
  useLayoutEffect(() => {
    const previous = shownValue.current;
    shownValue.current = value;
    const fromSwipe = swiped.current;
    swiped.current = false;
    if (previous !== value) {
      setWarm(true);
      if (viewport) placeTab(groupFor(key), viewport, kept.current, previous, value, fromSwipe);
    }
    if (!embla || embla.selectedScrollSnap() === index) return;
    const far = Math.abs(embla.selectedScrollSnap() - index) > 1;
    embla.scrollTo(index, far || prefersReducedMotion());
  }, [value, index, embla, viewport, key]);

  return (
    <div ref={attachViewport} {...{ [PAGER]: "" }} style={VIEWPORT}>
      <div style={TRACK}>
        {tabs.map((tab, i) => {
          const current = i === index;
          const ids = tabIds(id, tab);
          return (
            <div
              key={tab}
              ref={current ? setActive : undefined}
              {...(current
                ? { id: tabIds(id, value).panel, role: "tabpanel", "aria-labelledby": ids.tab }
                : { "aria-hidden": true, inert: true })}
              {...rest}
              style={{ ...style, ...SLIDE }}
              className={className}
            >
              <SlideActive.Provider value={current}>
                {current || (warm && Math.abs(i - index) === 1) ? children(tab) : null}
              </SlideActive.Provider>
            </div>
          );
        })}
      </div>
    </div>
  );
}
