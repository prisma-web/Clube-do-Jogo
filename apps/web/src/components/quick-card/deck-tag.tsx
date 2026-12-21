"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { DECK_GLOW, DECK_TAG as T, DECK_TAG_COLORS, deckEdgeGlow, deckGlowLeaving, deckTagArt, deckTagGlint, deckTagHalf, deckTagLit, deckTagPixel, deckTagShift, quickVoteLean, type DeckTagArt, type VoteChoice } from "@clube-do-jogo/domain";
import type { MotionValue } from "motion/react";
import { prefersReducedMotion } from "@/lib/motion";

const CHOICES: readonly VoteChoice[] = ["would_play", "would_not_play", "neutral"];
const PAD = 2;
const SCALE = 6;

interface Motion {
  x: MotionValue<number>;
  y: MotionValue<number>;
}

function paintSign(canvas: HTMLCanvasElement, art: DeckTagArt, lean: number, glint: number | null, still: boolean) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const colors = DECK_TAG_COLORS[art.choice];
  context.clearRect(0, 0, canvas.width, canvas.height);
  const placed = art.pixels.flatMap((pixel) => {
    const pose = deckTagPixel(pixel, art.choice, lean, still);
    return pose.shown ? [{ pixel, x: pixel.x + pose.dx + PAD, y: pixel.y + pose.dy + PAD }] : [];
  });
  const square = (x: number, y: number, width: number, height: number, color: string) => {
    context.fillStyle = color;
    context.fillRect(x * SCALE, y * SCALE, width * SCALE, height * SCALE);
  };
  for (const { x, y } of placed) square(x - 1, y - 1, 3, 4, T.ink);
  for (const { x, y } of placed) square(x, y + 1, 1, 1, colors.drop);
  for (const { pixel, x, y } of placed) square(x, y, 1, 1, deckTagLit(art, pixel, glint) ? "#ffffff" : pixel.light ? colors.light : colors.tone);
}

function DeckTag({ choice, x, y }: { choice: VoteChoice } & Motion) {
  const root = useRef<HTMLDivElement>(null);
  const sign = useRef<HTMLCanvasElement>(null);
  const art = useMemo(() => deckTagArt(choice), [choice]);
  useLayoutEffect(() => {
    const element = root.current;
    const canvas = sign.current;
    if (!element || !canvas) return;
    const still = prefersReducedMotion();
    let before = -1;
    let armedAt = 0;
    let frame = 0;
    const draw = (force = false) => {
      const lean = quickVoteLean(choice, x.get(), y.get());
      if (lean === before && !force) return;
      if (lean >= 1 && before < 1 && before >= 0 && !still) {
        armedAt = performance.now();
        cancelAnimationFrame(frame);
        const glow = () => {
          draw(true);
          if (performance.now() - armedAt < T.popMs) frame = requestAnimationFrame(glow);
        };
        frame = requestAnimationFrame(glow);
      }
      if (lean < 1) armedAt = 0;
      before = lean;
      element.style.visibility = lean > 0 ? "visible" : "hidden";
      element.style.opacity = String(still ? lean : 1);
      if (lean > 0) {
        const card = element.parentElement!;
        const box = card.getBoundingClientRect();
        const place = { centre: box.left + box.width / 2 - x.get(), screen: window.innerWidth, card: card.offsetWidth };
        element.style.left = `calc(50% + ${deckTagShift(choice, x.get(), deckTagHalf(art) * card.offsetWidth, place)}px)`;
      }
      if (lean > 0) paintSign(canvas, art, lean, armedAt ? deckTagGlint(performance.now() - armedAt) : null, still);
    };
    draw();
    const stops = [x.on("change", () => draw()), y.on("change", () => draw())];
    return () => {
      cancelAnimationFrame(frame);
      stops.forEach((stop) => stop());
    };
  }, [art, choice, x, y]);

  const columns = art.columns + PAD * 2;
  const rows = art.rows + PAD * 2 + 1;
  return (
    <div ref={root} aria-hidden className="deck-tag" data-sign={choice} style={{ top: `${T.centre * 100}%`, width: `${columns * art.unit * 100}cqw`, visibility: "hidden" }}>
      <canvas ref={sign} width={columns * SCALE} height={rows * SCALE} />
    </div>
  );
}

export function DeckTags({ x, y }: Motion) {
  return (
    <div className="deck-tags">
      {CHOICES.map((choice) => (
        <DeckTag key={choice} choice={choice} x={x} y={y} />
      ))}
    </div>
  );
}

function glowBackground(choice: VoteChoice) {
  const color = DECK_TAG_COLORS[choice].glow;
  const stops = DECK_GLOW.stops.map((at, i) => `color-mix(in srgb, ${color} ${DECK_GLOW.alphas[i] * 100}%, transparent) ${at * 100}%`).join(", ");
  const shape = choice === "neutral" ? `${DECK_GLOW.bottom.rx * 100}% ${DECK_GLOW.bottom.ry * 100}% at 50% 100%` : `${DECK_GLOW.side.rx * 100}% ${DECK_GLOW.side.ry * 100}% at ${choice === "would_play" ? 100 : 0}% ${DECK_GLOW.side.y * 100}%`;
  return `radial-gradient(ellipse ${shape}, ${stops})`;
}

export function DeckGlow({ top, leaving }: { top: Motion | null; leaving: readonly Motion[] }) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    const sides = Array.from(element.children) as HTMLElement[];
    const cards = [...(top ? [{ card: top, away: false }] : []), ...leaving.map((card) => ({ card, away: true }))];
    const draw = () => {
      const width = element.offsetWidth;
      CHOICES.forEach((choice, i) => {
        let strength = 0;
        for (const { card, away } of cards) {
          const [x, y] = [card.x.get(), card.y.get()];
          strength = Math.max(strength, deckEdgeGlow(quickVoteLean(choice, x, y)) * (away ? deckGlowLeaving(x, y, width) : 1));
        }
        sides[i].style.opacity = String(Math.min(1, strength));
      });
    };
    draw();
    const stops = cards.flatMap(({ card }) => [card.x.on("change", draw), card.y.on("change", draw)]);
    return () => stops.forEach((stop) => stop());
  }, [leaving, top]);
  return (
    <div ref={root} aria-hidden className="deck-glow">
      {CHOICES.map((choice) => (
        <i key={choice} data-sign={choice} style={{ background: glowBackground(choice), opacity: 0 }} />
      ))}
    </div>
  );
}
