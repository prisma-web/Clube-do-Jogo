"use client";

import { Check, Crown } from "lucide-react";
import {
  formatGotyCeremony,
  gotyCopy,
  gotyHeroView,
  gotyTiming,
  type GotyEventConfig,
  type GotyFullState,
} from "@clube-do-jogo/domain";
import { PersonAvatarStack } from "@/components/person-avatar-stack";
import { cn } from "@/lib/utils";
import { NomineeArt } from "./goty-art";

export function GotyHero({
  event,
  state,
  userId,
  onOpenMain,
}: {
  event: GotyEventConfig;
  state?: GotyFullState;
  userId: string;
  onOpenMain?: () => void;
}) {
  const { main, chosen, winner, caption, guessers } = gotyHeroView(state, userId);

  return (
    <section aria-label={event.title} className="card p-4 sm:p-6">
      <h1 className="font-display text-title1 text-label sm:text-large-title">{event.title}</h1>
      <p className="mt-1 text-subhead text-label-2">
        {gotyCopy.ceremonyHost}{event.ceremony_at && `, ${formatGotyCeremony(event.ceremony_at)}`}
      </p>
      <p className="tabular mt-1 text-subhead font-medium text-label">{gotyTiming(event)}</p>

      <div className="mt-4 max-w-xl">
        {main ? (
          <button
            type="button"
            onClick={onOpenMain}
            aria-label={`${caption}. Abrir Jogo do Ano`}
            className="group block w-full rounded-[calc(var(--r-card)-2px)] outline-none focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            <span aria-hidden className="grid grid-cols-6 gap-1.5 sm:gap-2">
              {main.nominees.slice(0, 6).map((nominee) => (
                <span
                  key={nominee.id}
                  className={cn(
                    "relative block transition-opacity",
                    winner && nominee.id !== winner.id && "opacity-45",
                  )}
                >
                  <NomineeArt
                    title={nominee.title}
                    imageUrl={nominee.image_url}
                    kind={nominee.nominee_kind}
                    compact
                    className="rounded-[6px]"
                  />
                  {nominee.id === chosen?.id && (
                    <span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-accent-solid text-accent-fg ring-2 ring-[var(--bg-2)]">
                      <Check className="size-3" strokeWidth={3.2} />
                    </span>
                  )}
                  {nominee.id === winner?.id && (
                    <span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-bg-2 ring-2 ring-[var(--bg-2)]">
                      <Crown className="rating-star size-3.5 fill-current" strokeWidth={2.2} />
                    </span>
                  )}
                </span>
              ))}
            </span>
            <span aria-hidden className="mt-2 block truncate text-footnote text-label-2 group-hover:text-label">
              {caption}
            </span>
          </button>
        ) : (
          <span aria-hidden className="block aspect-[6/1.62]" />
        )}
      </div>

      <div className="mt-4 flex min-h-8 items-center gap-2">
        {guessers.length > 0 && (
          <>
            <PersonAvatarStack people={guessers} max={5} size="size-7" />
            <span className="text-footnote text-label-2">
              <span className="tabular font-semibold text-label">{guessers.length}</span>{" "}
              {gotyCopy.guessersLine(guessers.length)}
            </span>
          </>
        )}
      </div>
    </section>
  );
}
