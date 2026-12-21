"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { DECK_FINALE as F, deckPalette, easeBack, impactKick, impactTime, phase, tossedCard } from "@clube-do-jogo/domain";
import { playDeckSound } from "@/lib/brand-sound";
import { accentHex, deckLayer, finaleEffects, runDeckClock } from "./deck-effects";
import { QuickCardBack } from "./quick-card";

const STAGE_MAX = 640;
const UNIT_MAX = 480;
const UNIT_SHARE = 0.62;
const CARD_WIDTH = 72;
const CARD_RATIO = 88 / 63;
const MARK_FROM = 0.2;
const MARK_MS = 420;

export function QuickDeckFinale({ markRef }: { markRef: RefObject<HTMLElement | null> }) {
  const [over, setOver] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    const flash = flashRef.current;
    const mark = markRef.current;
    if (!stage || !flash || !mark) return;
    const box = mark.getBoundingClientRect();
    const centre = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    const width = Math.min(STAGE_MAX, window.innerWidth);
    const height = window.innerHeight;
    const reach = (CARD_WIDTH * Math.hypot(1, CARD_RATIO)) / 2;
    stage.style.left = `${centre.x}px`;
    stage.style.top = `${centre.y}px`;
    const accent = accentHex(stage);
    flash.style.background = deckPalette(accent).flash;
    const layer = deckLayer(canvasRef.current);
    const effects = finaleEffects(accent, Math.min(UNIT_MAX, window.innerWidth) * UNIT_SHARE, height * 0.2);
    const cards = Array.from(stage.querySelectorAll<HTMLElement>(".qd-tossed"));
    const stopClock = runDeckClock(
      F.life,
      (clock) => {
        const t = impactTime(clock, F.impactAt, F.hold);
        const kick = impactKick(t, F.impactAt, F.kickLife, F.kick);
        stage.style.transform = `translate(${kick.x}px, ${kick.y}px)`;
        const left = t >= F.impactAt ? 1 - phase(t, F.impactAt, F.flashLife) : 0;
        flash.style.opacity = String(F.flash * left * left);
        mark.style.scale = String(MARK_FROM + (1 - MARK_FROM) * easeBack(phase(t, F.impactAt, MARK_MS), 2.6));
        if (layer) effects(layer, t);
        cards.forEach((element, index) => {
          const card = tossedCard(index, t, width, height, centre.y, reach);
          element.style.visibility = card.shown ? "visible" : "hidden";
          element.style.transform = `translate(-50%, -50%) translate(${card.x - width / 2}px, ${card.y - centre.y}px) rotate(${card.turn}rad)`;
        });
      },
      () => setOver(true),
    );
    const stopSound = playDeckSound("finale");
    return () => {
      stopClock();
      stopSound();
      mark.style.scale = "";
    };
  }, [markRef]);

  if (over) return null;
  return (
    <div aria-hidden className="qd-finale" data-quick-deck-finale>
      <div ref={flashRef} className="qd-flash" />
      <div ref={stageRef} className="qd-stage">
        <canvas ref={canvasRef} className="qd-effects" />
        {Array.from({ length: F.cards }, (_, index) => (
          <div key={index} className="qd-tossed" style={{ width: CARD_WIDTH, visibility: "hidden" }}>
            <QuickCardBack />
          </div>
        ))}
      </div>
    </div>
  );
}
