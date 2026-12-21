"use client";

import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { quickVoteLean, DECK_TAG as T, DECK_TAG_POP, DECK_TAG_RAYS, deckTagLetter, deckTagLine, deckTagRays, deckTagScale, deckTagShift, deckTagSkew, voteChoiceLabels, type VoteChoice } from "@clube-do-jogo/domain";
import type { MotionValue } from "motion/react";
import { prefersReducedMotion } from "@/lib/motion";

const TONES: Record<VoteChoice, string> = { would_play: "var(--green)", would_not_play: "var(--red)", neutral: T.calm };
const CHOICES: readonly VoteChoice[] = ["would_play", "would_not_play", "neutral"];
const cq = (share: number) => `${share * 100}cqw`;

function pop(element: Element | null, amount: number) {
  element?.animate([{ scale: String(1 + amount) }, { scale: "1" }], { duration: T.popMs, easing: "linear" });
}

function DeckTag({ choice, x, y }: { choice: VoteChoice; x: MotionValue<number>; y: MotionValue<number> }) {
  const root = useRef<HTMLDivElement>(null);
  const washRef = useRef<HTMLDivElement>(null);
  const word = voteChoiceLabels[choice].toUpperCase();
  const calm = choice === "neutral";
  useLayoutEffect(() => {
    const element = root.current;
    const wash = washRef.current;
    if (!element || !wash) return;
    const still = prefersReducedMotion();
    const letters = Array.from(element.querySelectorAll<HTMLElement>(".deck-tag-letter"));
    const centre = element.querySelector<HTMLElement>(".deck-tag-centre")!;
    const rays = element.querySelector<SVGElement>(".deck-tag-rays");
    const lines = element.querySelectorAll<HTMLElement>(".deck-tag-line");
    let before = -1;
    const draw = () => {
      const lean = quickVoteLean(choice, x.get(), y.get());
      if (lean === before) return;
      if (lean >= 1 && before >= 0 && !still && !calm) {
        letters.forEach((letter) => pop(letter, DECK_TAG_POP.letter));
        pop(rays, DECK_TAG_POP.rays);
      }
      before = lean;
      element.style.visibility = lean > 0 ? "visible" : "hidden";
      wash.style.visibility = element.style.visibility;
      centre.style.left = `${(0.5 + deckTagShift(choice, lean)) * 100}%`;
      wash.style.opacity = String((calm ? T.washAlpha : T.edgeAlpha) * lean);
      letters.forEach((letter, i) => {
        const pose = deckTagLetter(choice, i, letters.length, lean, still);
        letter.style.opacity = String(pose.alpha);
        letter.style.transform = `translate(${cq(pose.x)}, ${cq(pose.y)}) scale(${pose.scale})`;
      });
      if (rays) {
        const look = deckTagRays(lean, still);
        rays.style.opacity = String(look.alpha);
        rays.style.transform = `scale(${look.scale})`;
      }
      const line = deckTagLine(lean, still);
      lines.forEach((bar) => {
        bar.style.opacity = String(line.alpha);
        bar.style.transform = `translate(-50%, -50%) scaleX(${line.scale})`;
      });
    };
    draw();
    const stops = [x.on("change", draw), y.on("change", draw)];
    return () => stops.forEach((stop) => stop());
  }, [calm, choice, x, y]);

  const side = choice === "would_play" ? "270deg" : "90deg";
  const background = calm ? T.wash : `linear-gradient(${side}, color-mix(in srgb, var(--deck-tag) 80%, transparent), transparent ${T.edgeReach * 100}%)`;
  return (
    <>
      <div ref={washRef} aria-hidden className="deck-tag-wash" style={{ "--deck-tag": TONES[choice], background, mixBlendMode: calm ? "saturation" : undefined, visibility: "hidden" } as CSSProperties} />
      <div ref={root} aria-hidden className="deck-tag" style={{ "--deck-tag": TONES[choice], visibility: "hidden" } as CSSProperties}>
        <div className="deck-tag-centre" style={{ top: `${T.centre * 100}%` }}>
          {calm ? (
            [-1, 1].map((end) => (
              <i key={end} className="deck-tag-line" style={{ top: cq(end * T.lineGap), width: cq(T.lineWidth), height: cq(T.lineHeight), boxShadow: `0 0 0 ${cq(T.lineEdge)} ${T.ink}` }} />
            ))
          ) : (
            <svg className="deck-tag-rays" viewBox="-0.5 -0.5 1 1">
              {DECK_TAG_RAYS.map(({ points, light }) => (
                <path key={points.join()} d={`M${points.map((point) => point.join(" ")).join("L")}Z`} style={{ fill: light ? `color-mix(in srgb, var(--deck-tag) ${T.light * 100}%, #fff)` : "var(--deck-tag)" }} />
              ))}
            </svg>
          )}
          <div
            className="deck-tag-word"
            style={{
              fontSize: cq(T.size),
              fontWeight: T.weight,
              letterSpacing: `${T.spacing}em`,
              WebkitTextStroke: `${cq(T.outline)} ${T.ink}`,
              transform: `translate(-50%, -50%) scale(${deckTagScale(choice, word.length)}) skewX(${deckTagSkew(choice)}deg)`,
            }}
          >
            {[...word].map((letter, i) => (
              <span key={i} className="deck-tag-letter" style={{ filter: `drop-shadow(0 ${cq(T.drop)} 0 ${T.ink})` }}>
                {letter}
              </span>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

export function DeckTags({ x, y }: { x: MotionValue<number>; y: MotionValue<number> }) {
  return CHOICES.map((choice) => <DeckTag key={choice} choice={choice} x={x} y={y} />);
}
