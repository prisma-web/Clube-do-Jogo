"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useSheetOpen } from "./sheet";
import { useToastSwipe } from "./toast-swipe";

type ToastPlace = "top" | "bottom";

export interface ToastOptions {
  message: string;
  undo?: () => void;
  action?: { label: string; onAction: () => void };
  duration?: number;
  tone?: "default" | "error";
  busy?: boolean;
}

interface ToastItem extends ToastOptions {
  id: number;
  state: "open" | "closed";
}

const ToastContext = createContext<{
  show: (options: ToastOptions) => number;
  dismiss: (id?: number) => void;
}>({
  show: () => 0,
  dismiss: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [item, setItem] = useState<ToastItem | null>(null);
  const seq = useRef(0);
  const timer = useRef<number | undefined>(undefined);

  const duration = useRef(0);

  const dismiss = useCallback((id?: number) => {
    if (id !== undefined && id !== seq.current) return;
    window.clearTimeout(timer.current);
    setItem((current) => (current ? { ...current, state: "closed" } : current));
  }, []);

  const show = useCallback(
    (options: ToastOptions) => {
      window.clearTimeout(timer.current);
      const id = ++seq.current;
      setItem({ ...options, id, state: "open" });
      duration.current = options.duration ?? (options.busy ? 60_000 : options.undo || options.action ? 6000 : 4000);
      timer.current = window.setTimeout(() => dismiss(id), duration.current);
      return id;
    },
    [dismiss],
  );

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const swipe = useToastSwipe({
    onHold: (id) => {
      if (id === seq.current) window.clearTimeout(timer.current);
    },
    onRelease: (id) => {
      if (id !== seq.current) return;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => dismiss(id), duration.current);
    },
    onDismiss: (id) => {
      if (id === seq.current) window.clearTimeout(timer.current);
      setItem((current) => (current?.id === id ? null : current));
    },
  });

  const sheetOpen = useSheetOpen();
  const place: ToastPlace = sheetOpen ? "top" : "bottom";
  const [placed, setPlaced] = useState(place);
  const [moved, setMoved] = useState<{ from: ToastPlace; item: ToastItem } | null>(null);
  const [swapId, setSwapId] = useState<number | null>(null);
  if (placed !== place) {
    setPlaced(place);
    setMoved(item && item.state === "open" ? { from: placed, item } : null);
    setSwapId(item?.id ?? null);
  }
  const swapped = item !== null && swapId === item.id;

  const runAction = () => {
    if (!item) return;
    if (item.undo) item.undo();
    else item.action?.onAction();
    dismiss();
  };

  const render = (where: ToastPlace) => {
    const leaving = moved && moved.from === where && moved.from !== place ? moved.item : null;
    const shown = item && where === place ? item : leaving;
    if (!shown) return null;
    const compact = where === "top";
    const actionLabel = compact ? undefined : shown.undo ? "Desfazer" : shown.action?.label;
    return (
      <div
        key={`${shown.id}-${where}`}
        role={leaving ? undefined : "status"}
        aria-hidden={leaving ? true : undefined}
        data-state={shown.state}
        data-swap={leaving ? "out" : swapped ? "in" : undefined}
        {...(leaving || shown.state === "closed" ? {} : swipe(shown.id))}
        onAnimationEnd={() => {
          if (leaving) setMoved(null);
          else if (shown.state === "closed") setItem(null);
        }}
        className={cn(
          "ui-toast glass-strong pointer-events-auto flex touch-pan-y select-none min-h-12 min-w-0 max-w-[min(28rem,100%)] items-center gap-3 rounded-[24px] py-1.5 pl-5 pr-1.5 text-subhead text-label",
          !actionLabel && "pr-5",
          leaving && "pointer-events-none",
          shown.tone === "error" && "tone-negative tone-text",
        )}
      >
        {shown.busy && (
          <span
            aria-hidden
            className="size-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent text-label-2"
          />
        )}
        <span className={cn("min-w-0", shown.tone === "error" && !compact ? "line-clamp-3 py-1.5" : "truncate")}>
          {shown.message}
        </span>
        {actionLabel && (
          <button
            type="button"
            onClick={runAction}
            className="h-9 shrink-0 rounded-button bg-accent-soft px-4 text-subhead font-semibold text-accent-text transition-colors hover:bg-fill-3"
          >
            {actionLabel}
          </button>
        )}
      </div>
    );
  };

  return (
    <ToastContext.Provider value={{ show, dismiss }}>
      {children}
      <div aria-live="polite">
        <div className="toast-top pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+0.5rem)] z-[400] flex justify-center px-4">
          {render("top")}
        </div>
        <div className="toast-dock kb-bottom pointer-events-none fixed inset-x-0 z-[400] flex justify-center px-4 min-[900px]:pl-[var(--sidebar-w)]">
          {render("bottom")}
        </div>
      </div>
    </ToastContext.Provider>
  );
}
