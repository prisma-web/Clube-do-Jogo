"use client";

/**
 * HorizontalScroller ("Rolagem horizontal"): one row that scrolls sideways (chip rows, carousels, strips).
 * It adapts to how the person points, not to the kind of device (no user-agent sniffing):
 *
 * - Touch (`pointer: coarse`, no mouse): swipe only. No arrow buttons, no scrollbar; native momentum and
 *   scroll-snap do the job.
 * - Mouse or trackpad (`(any-hover: hover) and (any-pointer: fine)`, so a touch laptop counts as a mouse
 *   device): the same row, plus prev/next arrows that page by ~85 % of the visible width (smooth unless
 *   reduced motion) and disappear at the ends. Trackpad swipes and Shift + wheel keep working.
 * - Both: an edge fade appears only on a side that has more content, and grows with the distance scrolled
 *   (no pop). The scrollbar stays hidden: the fade, the arrows and the cut-off item already say "there is
 *   more", and a bar under a row of chips is noise.
 *
 * The arrows show and hide in CSS (a media-query variant), so the server render already matches the device:
 * no hydration mismatch and no layout shift. JS only measures the scroll position (which arrows/fades apply).
 *
 * Accessibility: pass `label` when the items are not focusable themselves (or to name a carousel): the row
 * becomes a focusable `region`, and the browser scrolls it with ← → once focused. The focus ring is drawn on
 * the frame, because the fade mask would clip it on the scroller. Arrows are a mouse affordance (`tabIndex=-1`):
 * keyboard people use Tab (focus scrolls the item into view) or ← → on the region. RTL works (logical sides).
 *
 * Portable: needs only React, Tailwind v4, lucide-react and `cn` (clsx + tailwind-merge). To copy it into
 * another project, change the `cn` import, the arrow look (`glass`, `text-label`, `rounded-button` and
 * `outline-accent` are this app's tokens), the default Portuguese arrow labels, and `prefersReducedMotion`
 * (this app also honours its own `<html data-reduce-motion="true">` setting).
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** A mouse or trackpad is available (even beside a touchscreen). Same condition as the arrows' CSS variant. */
export const FINE_POINTER_QUERY = "(any-hover: hover) and (any-pointer: fine)";

/**
 * Whether a mouse or trackpad is available, live (plugging a mouse into a tablet flips it). Prefer the CSS
 * variant `[@media(any-hover:hover)_and_(any-pointer:fine)]:` for anything visual; use this only when JS must
 * know. On the server and during hydration it returns `false` (touch first).
 */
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

// Per side: fully transparent up to `--hs-clear-*`, then a ramp to opaque at `--hs-fade-*` (px from that edge).
const MASK =
  "linear-gradient(to right, transparent var(--hs-clear-left, 0px), #000 var(--hs-fade-left, 0px), #000 calc(100% - var(--hs-fade-right, 0px)), transparent calc(100% - var(--hs-clear-right, 0px)))";

export function HorizontalScroller({
  label,
  className,
  scrollerClassName,
  arrowSize = "md",
  fade = 32,
  step = 0.85,
  previousLabel = "Anterior",
  nextLabel = "Próximo",
  children,
}: {
  /** Names the row and makes it a focusable region (← → scroll it). Use it when the items are not focusable. */
  label?: string;
  /** The frame (margins, `[--hs-arrow-inset:…]` to move the arrows in from the edges; default 0.25rem). */
  className?: string;
  /** The scrolling element, a flex row by default: gap, padding, `snap-x snap-mandatory`, scroll-padding… */
  scrollerClassName?: string;
  /** `sm` (32 px) for chip rows, `md` (40 px) for media carousels. */
  arrowSize?: "sm" | "md";
  /** Width of the edge fade, in px (0 turns it off). With a mouse the strip under the arrow is cleared first. */
  fade?: number;
  /** Share of the visible width an arrow scrolls. */
  step?: number;
  previousLabel?: string;
  nextLabel?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ start: false, end: false });
  // With arrows on screen, the strip under the button is fully cleared before the fade starts, so the item under
  // it does not peek out beside it.
  const finePointer = useFinePointer();
  const clear = fade > 0 && finePointer ? (arrowSize === "sm" ? 32 : 40) : 0;

  useEffect(() => {
    const scroller = ref.current;
    if (!scroller) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const rtl = getComputedStyle(scroller).direction === "rtl";
      const max = Math.max(scroller.scrollWidth - scroller.clientWidth, 0);
      // In RTL scrollLeft runs from 0 to -max: its absolute value is always the distance from the start.
      const fromStart = Math.min(Math.abs(scroller.scrollLeft), max);
      const toEnd = max - fromStart;
      // The fade grows with the distance scrolled (up to clear + fade), so it never pops in.
      const edge = (distance: number) => {
        const opaqueAt = Math.min(distance, clear + fade);
        return [Math.max(opaqueAt - fade, 0), opaqueAt] as const;
      };
      const [left, right] = rtl ? [edge(toEnd), edge(fromStart)] : [edge(fromStart), edge(toEnd)];
      scroller.style.setProperty("--hs-clear-left", `${left[0]}px`);
      scroller.style.setProperty("--hs-fade-left", `${left[1]}px`);
      scroller.style.setProperty("--hs-clear-right", `${right[0]}px`);
      scroller.style.setProperty("--hs-fade-right", `${right[1]}px`);
      const next = { start: fromStart > 1, end: toEnd > 1 };
      setMore((current) => (current.start === next.start && current.end === next.end ? current : next));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    // The row and every item: content that loads or changes size moves the ends.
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
        "relative has-[>[data-hs-scroller]:focus-visible]:outline-2 has-[>[data-hs-scroller]:focus-visible]:outline-offset-2 has-[>[data-hs-scroller]:focus-visible]:outline-accent/75",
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
        // Hidden unless a mouse or trackpad exists; at an end the arrow fades out and stops taking clicks.
        "glass absolute top-1/2 z-10 hidden -translate-y-1/2 place-items-center rounded-button text-label transition-[opacity,transform] duration-200 hover:scale-105 active:scale-95 disabled:pointer-events-none disabled:opacity-0 [@media(any-hover:hover)_and_(any-pointer:fine)]:grid",
        side === "start" ? "start-[var(--hs-arrow-inset,0.25rem)]" : "end-[var(--hs-arrow-inset,0.25rem)]",
        size === "sm" ? "size-8 [&_svg]:size-4" : "size-10 [&_svg]:size-5",
      )}
    >
      <Icon aria-hidden strokeWidth={2.4} className="rtl:-scale-x-100" />
    </button>
  );
}
