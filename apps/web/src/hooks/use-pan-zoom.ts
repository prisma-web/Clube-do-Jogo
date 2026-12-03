"use client";

import { useCallback, useEffect, useRef } from "react";

export interface PanZoomPoint {
  x: number;
  y: number;
}

export interface PanZoomChange {
  origin: PanZoomPoint;
  pan: PanZoomPoint;
  scale: number;
}

export interface PanZoomHandlers {
  onStart: (at: PanZoomPoint, event: PointerEvent) => boolean;
  onRebase: () => void;
  onChange: (change: PanZoomChange) => void;
  onEnd?: () => void;
  onWheelZoom?: (factor: number, at: PanZoomPoint) => void;
  onDoubleTap?: (at: PanZoomPoint) => void;
}

const TAP_SLOP = 8;
const TAP_MS = 400;
const DOUBLE_TAP_MS = 320;
const DOUBLE_TAP_SLOP = 28;

const distance = (a: PanZoomPoint, b: PanZoomPoint) => Math.hypot(a.x - b.x, a.y - b.y);

function wheelZoomFactor(event: Pick<WheelEvent, "deltaY" | "deltaMode">) {
  const pixels = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * 400 : event.deltaY;
  return Math.exp(-Math.max(-120, Math.min(120, pixels)) * 0.0025);
}

export function usePanZoom(handlers: PanZoomHandlers) {
  const api = useRef(handlers);
  useEffect(() => {
    api.current = handlers;
  });
  const detach = useRef<(() => void) | null>(null);
  useEffect(() => () => detach.current?.(), []);

  return useCallback((el: HTMLElement | null) => {
    detach.current?.();
    detach.current = null;
    if (!el) return;
    const pointers = new Map<number, PanZoomPoint>();
    let base: { origin: PanZoomPoint; spread: number } | null = null;
    let press: { at: PanZoomPoint; time: number; moved: boolean } | null = null;
    let lastTap: { at: PanZoomPoint; time: number } | null = null;

    const centroid = () => {
      const list = [...pointers.values()];
      return {
        x: list.reduce((sum, point) => sum + point.x, 0) / list.length,
        y: list.reduce((sum, point) => sum + point.y, 0) / list.length,
      };
    };
    const spread = () => {
      const [a, b] = [...pointers.values()];
      return a && b ? distance(a, b) : 0;
    };
    const rebase = () => {
      base = { origin: centroid(), spread: spread() };
      api.current.onRebase();
    };

    const down = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (pointers.size >= 2) return;
      const at = { x: event.clientX, y: event.clientY };
      if (!pointers.size) {
        if (!api.current.onStart(at, event)) return;
        press = { at, time: event.timeStamp, moved: false };
      } else if (press) press.moved = true;
      event.preventDefault();
      try {
        el.setPointerCapture(event.pointerId);
      } catch {
      }
      pointers.set(event.pointerId, at);
      rebase();
    };
    const move = (event: PointerEvent) => {
      if (!pointers.has(event.pointerId) || !base) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const now = centroid();
      if (press && distance(now, press.at) > TAP_SLOP) press.moved = true;
      const current = spread();
      api.current.onChange({
        origin: base.origin,
        pan: { x: now.x - base.origin.x, y: now.y - base.origin.y },
        scale: base.spread > 0 && current > 0 ? current / base.spread : 1,
      });
    };
    const up = (event: PointerEvent) => {
      if (!pointers.delete(event.pointerId)) return;
      if (pointers.size) {
        rebase();
        return;
      }
      base = null;
      api.current.onEnd?.();
      const tap = press && !press.moved && event.type === "pointerup" && event.timeStamp - press.time < TAP_MS ? press : null;
      press = null;
      if (!tap) {
        lastTap = null;
        return;
      }
      if (lastTap && tap.time - lastTap.time < DOUBLE_TAP_MS && distance(tap.at, lastTap.at) < DOUBLE_TAP_SLOP) {
        lastTap = null;
        api.current.onDoubleTap?.(tap.at);
      } else lastTap = { at: tap.at, time: event.timeStamp };
    };
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey || !api.current.onWheelZoom) return;
      event.preventDefault();
      api.current.onWheelZoom(wheelZoomFactor(event), { x: event.clientX, y: event.clientY });
    };

    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("lostpointercapture", up);
    el.addEventListener("wheel", wheel, { passive: false });
    detach.current = () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("lostpointercapture", up);
      el.removeEventListener("wheel", wheel);
    };
  }, []);
}
