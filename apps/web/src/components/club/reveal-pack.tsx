"use client";

import { useState, type CSSProperties } from "react";
import { REVEAL_PACK, revealDuration, revealPackLabels, type RevealCard } from "@clube-do-jogo/domain";
import { Button } from "@/components/ui/button";
import { GameCover } from "@/components/game-cover";

export function RevealPack({ cards }: { cards: readonly RevealCard[] }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface-card p-3">
      <h3 className="text-headline text-label">{revealPackLabels.title}</h3>
      <ul
        className="reveal-pack flex justify-center gap-2"
        data-open={open || undefined}
        style={{ "--flip": `${REVEAL_PACK.flipMs}ms`, "--glow": `${REVEAL_PACK.glowMs}ms`, "--glow-delay": `${revealDuration(cards.length)}ms` } as CSSProperties}
      >
        {cards.map((card, index) => (
          <li key={card.id} className="flex w-14 min-w-0 shrink-0 flex-col items-center gap-1">
            <span className="reveal-card" data-glows={card.glows || undefined} style={{ "--deal": `${index * REVEAL_PACK.dealMs}ms` } as CSSProperties}>
              <span className="reveal-card-turn">
                <span aria-hidden className="reveal-card-side grid place-items-center rounded-lg bg-fill-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/brand/logo.svg" alt="" className="size-8" />
                </span>
                <GameCover src={card.image ?? undefined} alt={card.title} className="reveal-card-side reveal-card-face h-full w-full rounded-lg object-cover" />
              </span>
            </span>
            <span className="w-full truncate text-center text-caption2 text-label-2">{card.title}</span>
          </li>
        ))}
      </ul>
      <Button size="sm" onClick={() => setOpen(!open)}>
        {open ? revealPackLabels.close : revealPackLabels.open}
      </Button>
    </section>
  );
}
