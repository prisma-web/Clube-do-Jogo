"use client";

import { useRef, type MouseEvent, type PointerEvent } from "react";
import { SWIPE_DISMISS_SLOP, swipeDismissDirection } from "@clube-do-jogo/domain";
import { prefersReducedMotion } from "@/lib/motion";

const VELOCITY_WINDOW_MS = 100;
const EXIT_MS = 200;

interface Drag {
  pointer: number;
  x: number;
  y: number;
  active: boolean;
  samples: Array<{ x: number; time: number }>;
}

export function keepOpenOnToast(event: { target: EventTarget | null; preventDefault: () => void }) {
  if (event.target instanceof Element && event.target.closest(".ui-toast")) event.preventDefault();
}

export function useToastSwipe({
  onHold,
  onRelease,
  onDismiss,
}: {
  onHold: (id: number) => void;
  onRelease: (id: number) => void;
  onDismiss: (id: number) => void;
}) {
  const drag = useRef<Drag | null>(null);
  const swallowClick = useRef(false);

  const velocity = ({ samples }: Drag, x: number, time: number) => {
    const from = samples.find((sample) => time - sample.time <= VELOCITY_WINDOW_MS);
    return from && time > from.time ? ((x - from.x) / (time - from.time)) * 1000 : 0;
  };

  const springBack = (toast: HTMLElement) => {
    toast.style.transition = prefersReducedMotion() ? "none" : `translate ${EXIT_MS}ms var(--ease-out-soft)`;
    toast.style.translate = "0px";
  };

  const slideOut = (toast: HTMLElement, id: number, direction: number) => {
    toast.style.pointerEvents = "none";
    toast.style.transition = `translate ${EXIT_MS}ms ease-out, opacity ${EXIT_MS}ms ease-out`;
    if (!prefersReducedMotion()) toast.style.translate = `${direction * window.innerWidth}px`;
    toast.style.opacity = "0";
    window.setTimeout(() => onDismiss(id), EXIT_MS);
  };

  const finish = (event: PointerEvent<HTMLElement>, id: number, cancelled: boolean) => {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    drag.current = null;
    if (!current.active) return;
    window.setTimeout(() => {
      swallowClick.current = false;
    });
    const toast = event.currentTarget;
    const moved = event.clientX - current.x;
    const direction = cancelled ? 0 : swipeDismissDirection(moved, velocity(current, event.clientX, event.timeStamp), toast.offsetWidth);
    if (direction) slideOut(toast, id, direction);
    else {
      springBack(toast);
      onRelease(id);
    }
  };

  return (id: number) => ({
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (event.button !== 0 || !event.isPrimary) return;
      swallowClick.current = false;
      drag.current = {
        pointer: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        active: false,
        samples: [{ x: event.clientX, time: event.timeStamp }],
      };
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const current = drag.current;
      if (!current || current.pointer !== event.pointerId) return;
      const dx = event.clientX - current.x;
      if (!current.active) {
        if (event.buttons === 0) {
          drag.current = null;
          return;
        }
        if (Math.abs(dx) < SWIPE_DISMISS_SLOP || Math.abs(dx) <= Math.abs(event.clientY - current.y)) return;
        current.active = true;
        swallowClick.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        event.currentTarget.style.transition = "none";
        onHold(id);
      }
      current.samples = [
        ...current.samples.filter((sample) => event.timeStamp - sample.time <= VELOCITY_WINDOW_MS),
        { x: event.clientX, time: event.timeStamp },
      ];
      event.currentTarget.style.translate = `${dx}px`;
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      finish(event, id, false);
    },
    onPointerCancel(event: PointerEvent<HTMLElement>) {
      finish(event, id, true);
    },
    onClickCapture(event: MouseEvent<HTMLElement>) {
      if (!swallowClick.current) return;
      swallowClick.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  });
}
