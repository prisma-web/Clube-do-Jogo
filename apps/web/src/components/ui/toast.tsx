"use client";

import { useRef, type MouseEvent } from "react";
import { Toaster, toast } from "sonner";
import { ACHIEVEMENT_TOAST_MS, SWIPE_DISMISS_SLOP, WEB_VIBRATION_MS } from "@clube-do-jogo/domain";
import { Trophy } from "lucide-react";
import { GameCover } from "@/components/game-cover";
import { cn } from "@/lib/utils";
import { useSheetOpen } from "./sheet";

export interface ToastOptions {
  message: string;
  undo?: () => void;
  action?: { label: string; onAction: () => void };
  duration?: number;
  tone?: "default" | "error";
  busy?: boolean;
  achievement?: { game: string; image: string | null };
}

let lastId = 0;

function show(options: ToastOptions) {
  const id = ++lastId;
  const duration = options.duration ?? (options.busy ? 60_000 : options.achievement ? ACHIEVEMENT_TOAST_MS : options.undo || options.action ? 6000 : 4000);
  if (options.achievement) navigator.vibrate?.([WEB_VIBRATION_MS.done].flat());
  toast.dismiss();
  toast.custom(() => <ToastBody id={id} {...options} />, { id, duration });
  return id;
}

function dismiss(id?: number) {
  toast.dismiss(id);
}

const api = { show, dismiss };

export function useToast() {
  return api;
}

function ToastBody({ id, message, undo, action, tone, busy, achievement }: ToastOptions & { id: number }) {
  const compact = useSheetOpen();
  const pressedAt = useRef<{ x: number; y: number } | null>(null);
  const actionLabel = compact ? undefined : undo ? "Desfazer" : action?.label;

  const runAction = (event: MouseEvent) => {
    const from = pressedAt.current;
    pressedAt.current = null;
    const dragged = from && event.detail > 0 && Math.hypot(event.clientX - from.x, event.clientY - from.y) >= SWIPE_DISMISS_SLOP;
    if (dragged) return;
    if (undo) undo();
    else action?.onAction();
    dismiss(id);
  };

  return (
    <div
      role="status"
      data-entrance={achievement ? "achievement" : undo ? "undo" : undefined}
      className={cn(
        "ui-toast glass-strong flex min-h-12 min-w-0 max-w-[min(28rem,100%)] select-none items-center gap-3 rounded-[24px] py-1.5 pl-5 pr-1.5 text-subhead text-label",
        !actionLabel && "pr-5",
        achievement && "pl-2",
        tone === "error" && "tone-negative tone-text",
      )}
    >
      {busy && (
        <span
          aria-hidden
          className="size-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent text-label-2"
        />
      )}
      {achievement ? (
        <span className="flex min-w-0 items-center gap-3">
          <span className="relative shrink-0">
            <GameCover src={achievement.image ?? undefined} alt="" sizes="36px" className="h-12 w-9 rounded-lg object-cover" />
            <span aria-hidden className="absolute -bottom-1 -right-2 grid size-5 place-items-center rounded-full bg-accent text-accent-fg">
              <Trophy className="size-3" />
            </span>
          </span>
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="text-balance font-semibold">{message}</span>
            <span className="truncate text-caption text-label-2">{achievement.game}</span>
          </span>
        </span>
      ) : (
        <span className={cn("min-w-0", tone === "error" && !compact ? "line-clamp-3 py-1.5" : "truncate")}>{message}</span>
      )}
      {actionLabel && (
        <button
          type="button"
          onPointerDown={(event) => {
            pressedAt.current = { x: event.clientX, y: event.clientY };
          }}
          onClick={runAction}
          className="h-9 shrink-0 rounded-button bg-accent-soft px-4 text-subhead font-semibold text-accent-text transition-colors hover:bg-fill-3"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const sheetOpen = useSheetOpen();
  return (
    <>
      {children}
      <Toaster
        position={sheetOpen ? "top-center" : "bottom-center"}
        className={cn("app-toaster", sheetOpen ? "toast-top" : "toast-dock")}
        visibleToasts={1}
        swipeDirections={["left", "right"]}
        customAriaLabel="Avisos"
      />
    </>
  );
}
