"use client";

import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { cubicBezier } from "motion/react";
import {
  BRAND_BUTTONS,
  BRAND_SHAPE,
  BRAND_SINK,
  brandSinkLook,
  DECK_CARD_GAP,
  DECK_MARK,
  DECK_PERSPECTIVE,
  DECK_SHOWS,
  deckBirthClip,
  deckBuildPose,
  deckDark,
  deckFlash,
  deckFlipPose,
  deckKick,
  deckMarkPose,
  deckOpeningMs,
  deckPalette,
  deckShownSide,
  DECK_SHADOW,
  impactTime,
  mixPose,
  phase,
  QUICK_CARD_BUTTON_SPAN,
  QUICK_CARD_MARK_SPAN,
  quickCardSeed,
  type DeckOpening,
  type DeckShow,
} from "@clube-do-jogo/domain";
import type { Playing } from "@/lib/brand-sound";
import { playOpening } from "@/lib/deck-sound";
import { CARD_BUBBLE, CARD_BUTTONS } from "./card-back-art";
import { accentHex, deckLayer, openingEffects, runDeckClock } from "./deck-effects";
import { QuickCardBack } from "./quick-card";

export type DeckPose = {
  readonly x: number;
  readonly y: number;
  readonly rotate: number;
  readonly scale: number;
};

const CARD_RADIUS = 0.046;
const fan = cubicBezier(0.3, 1.25, 0.5, 1);
const dimming = cubicBezier(0, 0, 0.58, 1);
const share = (units: number, of: number) => `${(units / of) * 100}%`;

function each<T extends Element>(root: Element, selector: string) {
  return Array.from(root.querySelectorAll<T & HTMLElement>(selector));
}

function drawDeck(table: HTMLElement, ids: readonly string[], stack: readonly DeckPose[], dim: readonly number[], show: DeckShow) {
  const T = show.enter;
  const width = table.offsetWidth;
  const height = table.offsetHeight;
  const pile = table.querySelector<HTMLElement>(".qd-pile")!;
  const mark = table.querySelector<HTMLElement>(".qd-mark")!;
  const bubble = table.querySelector<HTMLElement>(".qd-bubble")!;
  const cards = each(table, ".qd-card").map((element, depth) => ({
    element,
    depth,
    behind: ids.length - 1 - depth,
    seed: quickCardSeed(ids[depth]),
    cover: element.querySelector<HTMLElement>(".qd-cover"),
    back: element.querySelector<HTMLElement>(".qd-backside")!,
    glare: element.querySelector<HTMLElement>(".qd-glare")!,
    dimmer: element.querySelector<HTMLElement>(".qc-dimmer")!,
  }));
  const buttons = each(table, ".qd-button").map((element) => ({
    element,
    hole: element.querySelector<HTMLElement>(".qd-hole")!,
    cap: element.querySelector<HTMLElement>(".qd-cap")!,
    shade: element.querySelector<HTMLElement>(".qd-shade")!,
  }));
  return (t: number) => {
    const kick = deckKick(t, show);
    table.style.transform = `translate(${kick.x}px, ${kick.y}px)`;
    const flip = deckFlipPose(phase(t, T.flipAt, T.flipDuration), show);
    const covered = deckShownSide(flip.angle).art === "shadow";
    pile.style.transform = `translate3d(0, ${-flip.lift}px, ${flip.z}px) rotateZ(${flip.tilt}deg) scale(${flip.grow}) rotateY(${flip.angle}deg)`;
    const spread = fan(phase(t, T.fanAt, T.fanDuration));
    for (const { element, depth, behind, seed, cover, back, glare, dimmer } of cards) {
      const built = deckBuildPose(t, behind, seed, height, show);
      const place = stack[Math.min(depth, stack.length - 1)];
      const pose = mixPose(built, { x: place.x, y: place.y, r: place.rotate, s: place.scale }, spread);
      element.style.visibility = built.shown ? "visible" : "hidden";
      element.style.transform = `translate3d(${pose.x}px, ${pose.y}px, ${-depth * DECK_CARD_GAP}px) rotate(${pose.r}deg) scale(${pose.s})`;
      const clip = deckBirthClip(built.inset, width, height, width * CARD_RADIUS);
      back.style.clipPath = built.inset > 0 ? `inset(${clip.y}px ${clip.x}px round ${clip.radius}px)` : "";
      if (cover) cover.style.visibility = covered ? "inherit" : "hidden";
      glare.style.opacity = String(built.glare);
      dimmer.style.opacity = String(depth ? dimming(phase(t, T.fanAt, T.fanDuration)) * dim[Math.min(depth, dim.length - 1)] : 0);
    }
    const live = deckMarkPose(t, show);
    mark.style.visibility = live ? "visible" : "hidden";
    if (!live) return;
    mark.style.transform = `translate(-50%, -50%) translate(${live.jitterX * width}px, ${live.lift * (DECK_MARK.top - 0.5) * height + live.jitterY * width}px) scale(${live.scale / DECK_MARK.buildScale})`;
    bubble.style.opacity = String(live.bubble);
    bubble.style.transform = `scale(${live.bubbleScale})`;
    const sink = brandSinkLook(live.sink);
    buttons.forEach(({ hole, cap, shade }, slot) => {
      hole.style.opacity = String(sink.hole);
      cap.style.transform = `translateY(${share(sink.y, QUICK_CARD_BUTTON_SPAN)}) scale(${live.buttons[slot] * sink.scale})`;
      shade.style.opacity = String(sink.shade);
    });
  };
}

const SHADOW = `linear-gradient(135deg, ${DECK_SHADOW.colors.map((color, i) => `${color} ${DECK_SHADOW.stops[i] * 100}%`).join(", ")})`;

export function QuickDeckOpening({
  ids,
  renderFront,
  stack,
  dim,
  opening,
  reduced,
  stackRef,
  headerRef,
  controlsRef,
  onDone,
}: {
  ids: readonly string[];
  renderFront: (id: string) => ReactNode;
  stack: readonly DeckPose[];
  dim: readonly number[];
  opening: DeckOpening;
  reduced: boolean;
  stackRef: RefObject<HTMLElement | null>;
  headerRef: RefObject<HTMLElement | null>;
  controlsRef: RefObject<HTMLElement | null>;
  onDone: () => void;
}) {
  const tableRef = useRef<HTMLDivElement>(null);
  const underRef = useRef<HTMLCanvasElement>(null);
  const overRef = useRef<HTMLCanvasElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const darkRef = useRef<HTMLDivElement>(null);
  const show = DECK_SHOWS[opening];
  const done = useRef(onDone);
  useLayoutEffect(() => {
    done.current = onDone;
  });

  useLayoutEffect(() => {
    const T = show.enter;
    const animations: Animation[] = [];
    const run = (element: Element | null, from: Keyframe, options: KeyframeAnimationOptions) => {
      if (element) animations.push(element.animate([{ opacity: 0, ...from }, { opacity: 1, ...(from.transform ? { transform: "none" } : null) }], { fill: "both", ...options }));
    };
    const buttons = Array.from(controlsRef.current?.querySelectorAll("[data-choice]") ?? []);
    let sound: Playing | null = null;
    let stopClock = () => {};
    const cleanUp = () => {
      window.removeEventListener("keydown", end, true);
      window.removeEventListener("pointerdown", end, true);
      animations.forEach((animation) => animation.cancel());
      stopClock();
      sound?.stop();
    };
    const end = () => {
      cleanUp();
      done.current();
    };
    window.addEventListener("keydown", end, true);
    window.addEventListener("pointerdown", end, true);
    if (reduced) {
      const fade = { duration: T.reducedDuration, easing: "ease-out" };
      for (const element of [stackRef.current, headerRef.current, ...buttons]) run(element, {}, fade);
      stopClock = runDeckClock(deckOpeningMs(true, show), () => {}, end);
      return cleanUp;
    }
    const table = tableRef.current;
    if (!table) return cleanUp;
    run(headerRef.current, { transform: "translateY(-8px)" }, { duration: T.topDuration, delay: T.topAt, easing: "ease-out" });
    buttons.forEach((button, index) =>
      run(button, { transform: "translateY(16px)" }, { duration: T.buttonsDuration, delay: T.buttonsAt + index * T.buttonsStagger, easing: "cubic-bezier(.2,.8,.2,1)" }),
    );
    const accent = accentHex(table);
    const effects = openingEffects(accent, table.offsetWidth, table.offsetHeight, show);
    const under = deckLayer(underRef.current);
    const over = deckLayer(overRef.current);
    const flash = flashRef.current;
    if (flash) flash.style.background = deckPalette(accent).flash;
    const draw = drawDeck(table, ids, stack, dim, show);
    const dark = darkRef.current;
    const track = playOpening(opening);
    sound = track;
    stopClock = runDeckClock(
      deckOpeningMs(false, show),
      (clock) => {
        const t = impactTime(clock, T.burstAt, show.impact.hold);
        draw(t);
        if (under) effects.under(under, t);
        if (over) effects.over(over, t);
        if (flash) flash.style.opacity = String(deckFlash(t, show));
        if (dark) dark.style.opacity = String(deckDark(t, show));
      },
      end,
      track.position,
    );
    return cleanUp;
  }, [controlsRef, dim, headerRef, ids, opening, reduced, show, stack, stackRef]);

  if (reduced) return null;
  return (
    <>
      {show.power && <div ref={darkRef} aria-hidden className="qd-flash qd-dark" />}
      <div ref={flashRef} aria-hidden className="qd-flash" />
      <div ref={tableRef} aria-hidden className="qd-table" style={{ perspective: DECK_PERSPECTIVE }} data-quick-deck-opening>
        <canvas ref={underRef} className="qd-effects" />
        <div className="qd-pile">
          {ids.map((id, depth) => (
            <div key={id} className="qd-card" style={{ zIndex: ids.length - depth, visibility: "hidden" }}>
              <div className="qd-side">
                {renderFront(id)}
                <div className="qc-dimmer" style={{ opacity: 0 }} />
                {show.spin && <div className="qd-cover" style={{ background: SHADOW }} />}
              </div>
              <div className="qd-side qd-backside">
                <QuickCardBack />
                <div className="qd-glare" />
              </div>
            </div>
          ))}
        </div>
        <div className="qd-mark" style={{ width: `${DECK_MARK.size * DECK_MARK.buildScale * 100}%`, visibility: "hidden" }}>
          <div className="qd-bubble" style={{ backgroundImage: CARD_BUBBLE }} />
          {BRAND_BUTTONS.map(({ x, y, color }, slot) => (
            <div
              key={color}
              className="qd-button"
              style={{
                left: `calc(50% + ${share(x * BRAND_SHAPE.offset, QUICK_CARD_MARK_SPAN)})`,
                top: `calc(50% + ${share(y * BRAND_SHAPE.offset, QUICK_CARD_MARK_SPAN)})`,
                width: share(QUICK_CARD_BUTTON_SPAN, QUICK_CARD_MARK_SPAN),
              }}
            >
              <i className="qd-hole" style={{ width: share(BRAND_SINK.hole * 2, QUICK_CARD_BUTTON_SPAN) }} />
              <div className="qd-cap" style={{ backgroundImage: CARD_BUTTONS[slot] }}>
                <i className="qd-shade" style={{ width: share(BRAND_SHAPE.radius * 2, QUICK_CARD_BUTTON_SPAN) }} />
              </div>
            </div>
          ))}
        </div>
        <canvas ref={overRef} className="qd-effects" />
      </div>
    </>
  );
}
