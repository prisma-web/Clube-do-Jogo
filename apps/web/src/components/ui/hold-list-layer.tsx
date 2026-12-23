"use client";

import { AnimatePresence, motion, useIsPresent, type Variants } from "motion/react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";
import { useBackDismiss } from "@/hooks/use-back-dismiss";
import { motionTokens, prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { BACK, boxOf, EDGE, held, holdList, MAX_ROWS, PAD, ROW, rowAt, rowsOf, TITLE, useHoldListState, type ListRequest } from "./hold-list";
import { swallowNextClick } from "./hold-press";

const panelVariants: Variants = {
  hidden: (reduced: boolean) => (reduced ? { opacity: 0 } : { opacity: 0, transform: "translateY(6px) scale(0.9)" }),
  shown: { opacity: 1, transform: "translateY(0px) scale(1)", transition: { ...motionTokens.open, opacity: { duration: 0.1 } } },
  gone: ({ picked, reduced }: { picked: boolean; reduced: boolean }) =>
    reduced || picked
      ? { opacity: 0, transition: { duration: 0.14, ease: "easeOut" } }
      : { opacity: 0, transform: "translateY(0px) scale(0.94)", transition: { duration: 0.13, ease: "easeOut" } },
};

export function HoldListLayer() {
  const s = useHoldListState();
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
      else if (event.key === "ArrowDown") holdList.highlight(((holdList.highlighted() ?? -1) + 1) % n);
      else if (event.key === "ArrowUp") holdList.highlight(((holdList.highlighted() ?? n) - 1 + n) % n);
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

  useEffect(() => {
    if (hl === null || !held.rows) return;
    const top = hl * ROW;
    if (top < held.rows.scrollTop) held.rows.scrollTop = top;
    else if (top + ROW > held.rows.scrollTop + held.rows.clientHeight) held.rows.scrollTop = top + ROW - held.rows.clientHeight;
  }, [hl]);

  useEffect(() => {
    if (req.mode !== "drag" || rows.length <= MAX_ROWS) return;
    let frame = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      if (!held.finger?.slid || !held.rows) return;
      const b = held.rows.getBoundingClientRect();
      const speed = held.finger.y < b.top + EDGE ? -1 : held.finger.y > b.bottom - EDGE ? 1 : 0;
      if (!speed) return;
      held.rows.scrollTop += speed * 6;
      holdList.highlight(rowAt(held.finger.y));
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [req.mode, rows.length]);

  const onBackdrop = (event: PointerEvent<HTMLDivElement>) => {
    if (!tap || event.target !== event.currentTarget) return;
    event.preventDefault();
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
        transition={motionTokens.open}
      >
        <div aria-hidden className="flex shrink-0 items-center px-3 text-footnote font-semibold text-label-2" style={{ height: TITLE }}>
          <span className="truncate">{menu.title}</span>
        </div>
        <motion.div
          key={depth}
          ref={(el) => {
            held.rows = el;
            return () => {
              if (held.rows === el) held.rows = null;
            };
          }}
          className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain"
          initial={depth > 1 && !reduced ? { opacity: 0, transform: "translateX(18px)" } : false}
          animate={{ opacity: 1, transform: "translateX(0px)", transition: motionTokens.open }}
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
