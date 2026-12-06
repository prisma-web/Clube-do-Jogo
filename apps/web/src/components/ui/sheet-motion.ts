import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { TEXT_FIELD_SELECTOR } from "@/lib/keyboard";
import { prefersReducedMotion } from "@/lib/motion";
import { framesDuration, sampleSpring, spring, type Spring } from "@/lib/spring";
import { FingerSpeed, OVERLAY, ownsFinger } from "@/lib/touch";
import { shouldDismissSheet } from "./sheet-gesture";

const UP = 0.46;
const DOWN = 0.32;
const PAST = 32;
const SLOP = 6;
const BOTTOM_SHEET = "(width < 40rem)";

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

interface Drag {
  id: number;
  x: number;
  y: number;
  from: number;
  target: Element;
  speed: FingerSpeed;
  locked: boolean;
}

class SheetMotion {
  private close = () => {};
  private gone = () => {};
  private height = 0;
  private sheet: HTMLElement | null = null;
  private scrim: HTMLElement | null = null;
  private open = false;
  private on = false;
  private y = 0;
  private v = 0;
  private run: { animations: Animation[]; at: Spring | null } | null = null;
  private drag: Drag | null = null;

  report(close: () => void, gone: () => void) {
    this.close = close;
    this.gone = gone;
  }

  update(open: boolean, on: boolean) {
    if (open === this.open && on === this.on) return;
    this.open = open;
    this.on = on;
    if (!on || !this.sheet?.isConnected) {
      this.drag = null;
      if (this.sheet) this.rest();
      if (!open) this.gone();
      return;
    }
    if (open) this.enter();
    else this.settle(false);
  }

  setSheet = (el: HTMLElement | null) => {
    if (!el || el === this.sheet) return;
    this.sheet = el;
    this.listen(el);
    if (!this.on || !this.open) return;
    this.y = this.height = el.offsetHeight;
    this.v = 0;
    this.enter();
  };

  setScrim = (el: HTMLElement | null) => {
    if (!el || el === this.scrim) return;
    this.scrim = el;
    this.listen(el);
  };

  private enter() {
    this.drag = null;
    this.letThrough(false);
    if (prefersReducedMotion()) this.dissolve(true);
    else this.settle(true);
  }

  private letThrough(on: boolean) {
    for (const el of [this.sheet, this.scrim]) el?.toggleAttribute("data-swiped", on);
  }

  private now() {
    const run = this.run;
    if (!run?.at) return { y: this.y, v: this.v };
    const { y, v } = run.at(Number(run.animations[0]?.currentTime ?? 0) / 1000);
    return { y: clamp(y, 0, this.height), v };
  }

  private stop() {
    const { y, v } = this.now();
    this.y = y;
    this.v = v;
    for (const animation of this.run?.animations ?? []) animation.cancel();
    this.run = null;
  }

  private hold() {
    this.stop();
    if (!this.sheet) return;
    this.height = this.sheet.offsetHeight;
    this.sheet.style.willChange = "transform";
    if (this.scrim) this.scrim.style.willChange = "opacity";
    this.place(this.y);
  }

  private place(y: number) {
    this.y = clamp(y, 0, this.height);
    if (this.sheet) this.sheet.style.transform = `translate3d(0,${this.y}px,0)`;
    if (this.scrim) this.scrim.style.opacity = String(1 - this.y / (this.height || 1));
  }

  private rest() {
    for (const animation of this.run?.animations ?? []) animation.cancel();
    this.run = null;
    this.y = this.v = 0;
    for (const el of [this.sheet, this.scrim]) el?.style.removeProperty("will-change");
    this.sheet?.style.removeProperty("transform");
    this.scrim?.style.removeProperty("opacity");
  }

  private settle(up: boolean) {
    const { sheet, scrim } = this;
    if (!sheet) return;
    if (prefersReducedMotion()) return up ? this.rest() : this.dissolve(false);
    this.stop();
    const height = (this.height = sheet.offsetHeight || 1);
    const at = up ? spring(this.y, this.v, 0, UP, { overshoot: false }) : spring(this.y, this.v, height + PAST, DOWN);
    const ys = [...sampleSpring(at, (y) => (up ? y < 0.5 : y >= height)), up ? 0 : height];
    this.play(
      [
        [sheet, ys.map((y) => ({ transform: `translate3d(0,${y}px,0)` }))],
        [scrim, ys.map((y) => ({ opacity: 1 - clamp(y / height, 0, 1) }))],
      ],
      framesDuration(ys),
      up,
      at,
    );
  }

  private dissolve(up: boolean) {
    const elements = [this.sheet, this.scrim];
    const from = elements.map((el) => (up && !this.run ? 0 : el ? Number(getComputedStyle(el).opacity) : 1));
    this.stop();
    this.play(
      elements.map((el, i) => [el, [{ opacity: from[i] }, { opacity: up ? 1 : 0 }]]),
      up ? 200 : 150,
      up,
      null,
    );
  }

  private play(tracks: Array<[HTMLElement | null, Keyframe[]]>, duration: number, up: boolean, at: Spring | null) {
    const animations = tracks.flatMap(([el, frames]) => (el ? [el.animate(frames, { duration, fill: "forwards" })] : []));
    this.run = { animations, at };
    animations[0].onfinish = () => {
      if (up) return this.rest();
      this.y = this.height;
      this.v = 0;
      this.gone();
    };
  }

  private listen(el: HTMLElement) {
    el.addEventListener("touchstart", this.onStart, { passive: true });
    el.addEventListener("touchmove", this.onMove, { passive: false });
    el.addEventListener("touchend", this.onEnd, { passive: true });
    el.addEventListener("touchcancel", this.onEnd, { passive: true });
    el.addEventListener("pointerdown", this.onMouse);
  }

  private onStart = (event: TouchEvent) => {
    if (this.drag?.locked) return this.release(0);
    const touch = event.touches[0];
    if (this.on && this.open && event.touches.length === 1 && event.target instanceof Element)
      this.begin(touch.identifier, touch.clientX, touch.clientY, event.target);
  };

  private begin(id: number, x: number, y: number, target: Element) {
    this.drag = { id, x, y, from: 0, target, speed: new FingerSpeed(), locked: false };
  }

  private onMove = (event: TouchEvent) => {
    const drag = this.drag;
    const touch = drag && [...event.changedTouches].find((item) => item.identifier === drag.id);
    if (!touch) return;
    if (!drag.locked) {
      const dy = touch.clientY - drag.y;
      if (Math.hypot(touch.clientX - drag.x, dy) < SLOP) return;
      if (event.defaultPrevented || !event.cancelable || dy <= Math.abs(touch.clientX - drag.x) || !this.canDrag(drag.target)) {
        this.drag = null;
        return;
      }
      this.lock(touch.clientY);
    }
    event.preventDefault();
    this.dragTo(touch.clientY, event.timeStamp);
  };

  private lock(y: number) {
    const drag = this.drag;
    if (!drag) return;
    this.hold();
    drag.locked = true;
    drag.y = y;
    drag.from = this.y;
  }

  private dragTo(y: number, at: number) {
    const drag = this.drag;
    if (!drag) return;
    drag.speed.add(at, y);
    this.place(drag.from + y - drag.y);
  }

  private onEnd = (event: TouchEvent) => {
    const drag = this.drag;
    if (!drag || ![...event.changedTouches].some((item) => item.identifier === drag.id)) return;
    if (drag.locked) this.release(event.type === "touchend" ? drag.speed.at(event.timeStamp) : 0, event.type === "touchend");
    else this.drag = null;
  };

  private onMouse = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" || event.button !== 0 || !this.on || !this.open || !(event.target instanceof Element)) return;
    if (!event.target.closest("[data-sheet-handle]")) return;
    event.preventDefault();
    this.begin(-1, event.clientX, event.clientY, event.target);
    this.lock(event.clientY);
    const move = (next: PointerEvent) => this.dragTo(next.clientY, next.timeStamp);
    const up = (next: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      if (this.drag) this.release(this.drag.speed.at(next.timeStamp));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
  };

  private canDrag(target: Element) {
    const sheet = this.sheet;
    if (!sheet) return false;
    const top = [...document.querySelectorAll(OVERLAY)].filter((el) => el.getAttribute("data-state") !== "closed").at(-1);
    if (top && !sheet.contains(top)) return false;
    const coming = this.now().y > 8;
    for (let el: Element | null = target; el && el !== sheet && el !== this.scrim; el = el.parentElement) {
      if (el.hasAttribute("data-no-sheet-drag")) return false;
      const style = getComputedStyle(el);
      if (ownsFinger(el, style)) return false;
      if (!coming && el.scrollTop > 0 && (style.overflowY === "auto" || style.overflowY === "scroll")) return false;
    }
    return true;
  }

  private release(speed: number, lifted = true) {
    this.drag = null;
    this.v = speed * 1000;
    if (!lifted || !shouldDismissSheet({ moved: this.y, speed, height: this.height })) return this.settle(true);
    const field = document.activeElement;
    if (field instanceof HTMLElement && field.matches(TEXT_FIELD_SELECTOR) && this.sheet?.contains(field))
      flushSync(() => field.blur());
    this.letThrough(true);
    this.close();
    requestAnimationFrame(() => {
      if (!this.open || this.run || this.drag) return;
      this.letThrough(false);
      this.settle(true);
    });
  }
}

function subscribeWidth(listener: () => void) {
  const query = window.matchMedia(BOTTOM_SHEET);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

export function useSheetMotion(open: boolean, close: () => void) {
  const on = useSyncExternalStore(
    subscribeWidth,
    () => window.matchMedia(BOTTOM_SHEET).matches,
    () => false,
  );
  const [motion] = useState(() => new SheetMotion());
  const [present, setPresent] = useState(open);
  if (open && !present) setPresent(true);
  useLayoutEffect(() => motion.report(close, () => setPresent(false)), [motion, close]);
  useLayoutEffect(() => motion.update(open, on), [motion, open, on]);
  return {
    forceMount: on && present ? (true as const) : undefined,
    sheetRef: motion.setSheet,
    scrimRef: motion.setScrim,
    moves: on ? "" : undefined,
  };
}
