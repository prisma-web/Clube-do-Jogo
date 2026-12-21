import {
  BRAND_BUTTON_HOLD,
  BRAND_BUTTON_PULSE,
  BRAND_CHARGE,
  BRAND_SLOT_COLORS,
  brandButtonPop,
  brandButtonPopMs,
  brandButtonRings,
  brandCharge,
  brandChargeStep,
  brandHoldShake,
  brandReleaseShake,
  brandReleaseShakeMs,
  brandRingAt,
  brandSoundLevel,
  brandStrikeVibrationMs,
  type BrandRing,
  type BrandShake,
} from "@clube-do-jogo/domain";
import { playPlim, vibrate } from "./brand-sound";
import { prefersReducedMotion } from "./reduced-motion";

const NS = "http://www.w3.org/2000/svg";
const MARGIN = BRAND_BUTTON_PULSE.reachPx + BRAND_BUTTON_PULSE.chargeReachPx + BRAND_BUTTON_PULSE.width + BRAND_BUTTON_PULSE.chargeWidth;
const TICK_MS = 6;
const FULL_TICK_MS = 14;
const RELEASE = "brand-release";
const POP_FRAMES = 14;
const SHAKE_FRAMES = 16;

interface Ring {
  svg: SVGSVGElement;
  paths: SVGPathElement[];
  width: number;
  height: number;
  radius: number;
}

interface Hold {
  start: number;
  frame: number;
  step: number;
  charge: number;
  preview: Ring | null;
  shine: HTMLElement | null;
}

const runs = new WeakMap<HTMLElement, number>();

const holds = new WeakMap<HTMLElement, Hold>();
const released = new WeakMap<HTMLElement, number>();

function outline(width: number, height: number, radius: number, grow: number) {
  const left = MARGIN - grow;
  const top = MARGIN - grow;
  const right = MARGIN + width + grow;
  const bottom = MARGIN + height + grow;
  const r = Math.min(radius, height / 2, width / 2) + grow;
  const cx = MARGIN + width / 2;
  return `M${cx} ${top}H${right - r}A${r} ${r} 0 0 1 ${right} ${top + r}V${bottom - r}A${r} ${r} 0 0 1 ${right - r} ${bottom}H${left + r}A${r} ${r} 0 0 1 ${left} ${bottom - r}V${top + r}A${r} ${r} 0 0 1 ${left + r} ${top}Z`;
}

function makeRing(button: HTMLElement): Ring {
  const width = button.offsetWidth;
  const height = button.offsetHeight;
  const radius = parseFloat(getComputedStyle(button).borderTopLeftRadius) || 0;
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", String(width + MARGIN * 2));
  svg.setAttribute("height", String(height + MARGIN * 2));
  Object.assign(svg.style, { position: "absolute", left: `${-MARGIN}px`, top: `${-MARGIN}px`, overflow: "visible", pointerEvents: "none", opacity: "0" });
  const paths = BRAND_SLOT_COLORS.map((color, slot) => {
    const path = document.createElementNS(NS, "path");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", color);
    path.setAttribute("stroke-linecap", "butt");
    path.setAttribute("pathLength", "1");
    path.setAttribute("stroke-dasharray", "0.25 0.75");
    path.setAttribute("stroke-dashoffset", String(0.125 - slot * 0.25));
    svg.appendChild(path);
    return path;
  });
  button.appendChild(svg);
  return { svg, paths, width, height, radius };
}

function drawRing(ring: Ring, grow: number, stroke: number, alpha: number) {
  const d = outline(ring.width, ring.height, ring.radius, grow);
  for (const path of ring.paths) {
    path.setAttribute("d", d);
    path.setAttribute("stroke-width", String(stroke));
  }
  ring.svg.style.opacity = String(alpha);
}

const shakeStyle = ({ x, degrees }: BrandShake) => ({ translate: `${x}px 0px`, rotate: `${degrees}deg` });

function steady(button: HTMLElement) {
  button.style.translate = "";
  button.style.rotate = "";
}

function shakeThenPop(button: HTMLElement, charge: number, shakeMs: number) {
  if (shakeMs) {
    const frames = Array.from({ length: SHAKE_FRAMES + 1 }, (_, i) => ({ ...shakeStyle(brandReleaseShake(i / SHAKE_FRAMES, charge)), scale: String(BRAND_BUTTON_HOLD.pressScale) }));
    button.animate(frames, { id: RELEASE, duration: shakeMs, easing: "linear" });
  }
  const pop = Array.from({ length: POP_FRAMES + 1 }, (_, i) => ({ scale: String(1 - (1 - BRAND_BUTTON_HOLD.pressScale) * (1 - brandButtonPop(i / POP_FRAMES))) }));
  button.animate(pop, { id: RELEASE, duration: brandButtonPopMs(charge), delay: shakeMs, easing: "linear" });
}

function stop(button: HTMLElement) {
  const hold = holds.get(button);
  if (!hold) return null;
  cancelAnimationFrame(hold.frame);
  hold.preview?.svg.remove();
  if (hold.shine) hold.shine.style.opacity = "0";
  steady(button);
  holds.delete(button);
  return hold;
}

export function brandPressDown(event: React.PointerEvent<HTMLElement>) {
  if (event.button !== 0) return;
  const button = event.currentTarget;
  stop(button);
  released.delete(button);
  button.getAnimations().forEach((animation) => animation.id === RELEASE && animation.cancel());
  runs.set(button, (runs.get(button) ?? 0) + 1);
  const calm = prefersReducedMotion();
  const hold: Hold = {
    start: performance.now(),
    frame: 0,
    step: 0,
    charge: 0,
    preview: null,
    shine: calm ? null : button.querySelector<HTMLElement>("[data-brand-shine]"),
  };
  holds.set(button, hold);
  const loop = (now: number) => {
    if (!button.isConnected || (button as HTMLButtonElement).disabled) {
      stop(button);
      return;
    }
    hold.charge = brandCharge(now - hold.start);
    const step = brandChargeStep(hold.charge);
    if (step > hold.step) {
      hold.step = step;
      vibrate(step === BRAND_CHARGE.steps ? FULL_TICK_MS : TICK_MS);
    }
    if (!calm && hold.charge > 0) {
      hold.preview ??= makeRing(button);
      drawRing(hold.preview, BRAND_BUTTON_PULSE.width / 2, BRAND_BUTTON_PULSE.width, BRAND_BUTTON_PULSE.previewAlpha * hold.charge);
      if (hold.shine) hold.shine.style.opacity = String(BRAND_BUTTON_HOLD.brighten * hold.charge);
      Object.assign(button.style, shakeStyle(brandHoldShake(now - hold.start)));
    }
    if (hold.charge < 1 || !calm) hold.frame = requestAnimationFrame(loop);
  };
  hold.frame = requestAnimationFrame(loop);
}

export function brandPressUp(event: React.PointerEvent<HTMLElement>) {
  const hold = stop(event.currentTarget);
  if (hold) released.set(event.currentTarget, brandCharge(performance.now() - hold.start));
}

export function brandPressCancel(event: React.PointerEvent<HTMLElement>) {
  if (stop(event.currentTarget)) released.delete(event.currentTarget);
}

function expand(button: HTMLElement, spec: BrandRing) {
  const ring = makeRing(button);
  const start = performance.now();
  const frame = (now: number) => {
    const state = brandRingAt(spec, now - start);
    if (state) drawRing(ring, spec.reach * state.progress + spec.width / 2, spec.width, state.alpha);
    else ring.svg.style.opacity = "0";
    if (now - start < spec.delayMs + spec.ms) requestAnimationFrame(frame);
    else ring.svg.remove();
  };
  requestAnimationFrame(frame);
}

export function brandStrike(button: HTMLElement): boolean {
  const charge = released.get(button) ?? 0;
  released.delete(button);
  const calm = prefersReducedMotion();
  const shakeMs = calm ? 0 : brandReleaseShakeMs(charge);
  const run = runs.get(button);
  const land = () => {
    playPlim(charge);
    vibrate(brandStrikeVibrationMs(charge));
    if (calm || !button.isConnected || run !== runs.get(button)) return;
    brandButtonRings(charge).forEach((spec) => expand(button, spec));
  };
  if (!calm) shakeThenPop(button, charge, shakeMs);
  if (shakeMs) setTimeout(land, shakeMs);
  else land();
  return brandSoundLevel(charge) === "strong";
}
