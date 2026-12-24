"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export const FINE_POINTER_QUERY = "(any-hover: hover) and (any-pointer: fine)";

export function useFinePointer() {
  return useSyncExternalStore(
    subscribeFinePointer,
    () => window.matchMedia(FINE_POINTER_QUERY).matches,
    () => false,
  );
}

function subscribeFinePointer(listener: () => void) {
  const list = window.matchMedia(FINE_POINTER_QUERY);
  list.addEventListener("change", listener);
  return () => list.removeEventListener("change", listener);
}

function prefersReducedMotion() {
  return (
    document.documentElement.dataset.reduceMotion === "true" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

const MASK =
  "linear-gradient(to right, transparent var(--hs-clear-left, 0px), #000 var(--hs-fade-left, 0px), #000 calc(100% - var(--hs-fade-right, 0px)), transparent calc(100% - var(--hs-clear-right, 0px)))";

export function HorizontalScroller({
  label,
  className,
  scrollerClassName,
  arrowSize = "md",
  fade = 12,
  step = 0.85,
  previousLabel = "Anterior",
  nextLabel = "Próximo",
  children,
}: {
  label?: string;
  className?: string;
  scrollerClassName?: string;
  arrowSize?: "sm" | "md";
  fade?: number;
  step?: number;
  previousLabel?: string;
  nextLabel?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ start: false, end: false });
  const finePointer = useFinePointer();
  const clear = fade > 0 && finePointer ? (arrowSize === "sm" ? 32 : 40) : 0;

  useEffect(() => {
    const scroller = ref.current;
    if (!scroller) return;
    let frame = 0;
    let written = "";
    const measure = () => {
      frame = 0;
      const rtl = getComputedStyle(scroller).direction === "rtl";
      const max = Math.max(scroller.scrollWidth - scroller.clientWidth, 0);
      const fromStart = Math.min(Math.abs(scroller.scrollLeft), max);
      const toEnd = max - fromStart;
      const edge = (distance: number) => {
        const opaqueAt = Math.min(distance, clear + fade);
        return [Math.max(opaqueAt - fade, 0), opaqueAt] as const;
      };
      const [left, right] = rtl ? [edge(toEnd), edge(fromStart)] : [edge(fromStart), edge(toEnd)];
      const edges = `${left[0]} ${left[1]} ${right[0]} ${right[1]}`;
      if (edges !== written) {
        written = edges;
        scroller.style.setProperty("--hs-clear-left", `${left[0]}px`);
        scroller.style.setProperty("--hs-fade-left", `${left[1]}px`);
        scroller.style.setProperty("--hs-clear-right", `${right[0]}px`);
        scroller.style.setProperty("--hs-fade-right", `${right[1]}px`);
      }
      const next = { start: fromStart > 1, end: toEnd > 1 };
      setMore((current) => (current.start === next.start && current.end === next.end ? current : next));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const resize = new ResizeObserver(schedule);
    const observe = () => {
      resize.disconnect();
      resize.observe(scroller);
      for (const child of scroller.children) resize.observe(child);
    };
    const mutations = new MutationObserver(() => {
      observe();
      schedule();
    });
    observe();
    mutations.observe(scroller, { childList: true });
    scroller.addEventListener("scroll", schedule, { passive: true });
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutations.disconnect();
      scroller.removeEventListener("scroll", schedule);
    };
  }, [clear, fade]);

  const page = useCallback(
    (direction: 1 | -1) => {
      const scroller = ref.current;
      if (!scroller) return;
      const rtl = getComputedStyle(scroller).direction === "rtl";
      scroller.scrollBy({
        left: direction * (rtl ? -1 : 1) * scroller.clientWidth * step,
        behavior: prefersReducedMotion() ? "instant" : "smooth",
      });
    },
    [step],
  );

  const mask = fade > 0 ? MASK : undefined;

  return (
    <div
      className={cn(
        "relative has-[>[data-hs-scroller]:focus-visible]:outline-2 has-[>[data-hs-scroller]:focus-visible]:-outline-offset-2 has-[>[data-hs-scroller]:focus-visible]:outline-accent/75",
        className,
      )}
    >
      <div
        ref={ref}
        data-hs-scroller=""
        role={label ? "region" : undefined}
        aria-label={label}
        tabIndex={label ? 0 : undefined}
        style={{ maskImage: mask, WebkitMaskImage: mask }}
        className={cn(
          "flex overflow-x-auto overflow-y-hidden overscroll-x-contain outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          scrollerClassName,
        )}
      >
        {children}
      </div>
      <ScrollArrow side="start" visible={more.start} label={previousLabel} size={arrowSize} onClick={() => page(-1)} />
      <ScrollArrow side="end" visible={more.end} label={nextLabel} size={arrowSize} onClick={() => page(1)} />
    </div>
  );
}

function ScrollArrow({
  side,
  visible,
  label,
  size,
  onClick,
}: {
  side: "start" | "end";
  visible: boolean;
  label: string;
  size: "sm" | "md";
  onClick: () => void;
}) {
  const Icon = side === "start" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      aria-hidden={!visible}
      title={label}
      disabled={!visible}
      onClick={onClick}
      className={cn(
        "glass absolute top-1/2 z-10 hidden -translate-y-1/2 place-items-center rounded-button text-label transition-[opacity,transform] duration-200 hover:scale-105 active:scale-95 disabled:pointer-events-none disabled:opacity-0 [@media(any-hover:hover)_and_(any-pointer:fine)]:grid",
        side === "start" ? "start-[var(--hs-arrow-inset,0.25rem)]" : "end-[var(--hs-arrow-inset,0.25rem)]",
        size === "sm" ? "size-8 [&_svg]:size-4" : "size-10 [&_svg]:size-5",
      )}
    >
      <Icon aria-hidden strokeWidth={2.4} className="rtl:-scale-x-100" />
    </button>
  );
}
