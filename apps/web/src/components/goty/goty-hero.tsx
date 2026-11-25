"use client";

import { Check, Clock, Crown } from "lucide-react";
import type { GotyEventConfig, GotyFullState } from "@clube-do-jogo/domain";
import { PersonAvatarStack } from "@/components/person-avatar-stack";
import { cn } from "@/lib/utils";
import { NomineeArt } from "./goty-art";
import { formatGotyCeremony, gotyTiming, GOTY_MAIN_CATEGORY } from "./use-goty";

/**
 * The edition as a ceremony, on the cycle hero's material (`.cycle-hero*`, finished by each theme): the art of
 * the member's Jogo do Ano guess (or the winner, or the first nominee) printed behind, the gold crowned seal,
 * the title, the deadline and the six Jogo do Ano nominees as a line-up. Tapping the line-up opens that
 * category; the faces below are the members guessing.
 */
export function GotyHero({
  event,
  state,
  userId,
  onOpenMain,
}: {
  event: GotyEventConfig;
  /** Until it loads, the line-up and the faces keep their height. */
  state?: GotyFullState;
  userId: string;
  onOpenMain?: () => void;
}) {
  const main = state?.categories.find((category) => category.slug === GOTY_MAIN_CATEGORY) ?? null;
  const myGuess = main ? state!.bolaoVotes.find((vote) => vote.user_id === userId && vote.category_id === main.id) : undefined;
  const chosen = main?.nominees.find((nominee) => nominee.id === myGuess?.nominee_id) ?? null;
  const winner = main?.nominees.find((nominee) => nominee.id === main.winner_nominee_id) ?? null;
  const cover =
    (winner ?? chosen)?.image_url ||
    main?.nominees.find((nominee) => nominee.image_url)?.image_url ||
    null;
  const guessers = state
    ? state.profiles.filter((profile) => state.bolaoVotes.some((vote) => vote.user_id === profile.id))
    : [];
  const caption = winner
    ? `Jogo do Ano: ${winner.title}`
    : chosen
      ? `Seu Jogo do Ano: ${chosen.title}`
      : "Jogo do Ano: sem palpite";

  return (
    <section aria-label={event.title} className="cycle-hero">
      {cover && (
        <div aria-hidden className="cycle-hero-backdrop">
          <img src={cover} alt="" />
        </div>
      )}
      <div aria-hidden className="cycle-hero-shade" />
      <div className="relative flex flex-col items-center px-5 pb-6 pt-6 text-center sm:items-start sm:px-8 sm:py-8 sm:text-left">
        <p className="cycle-hero-chip">
          <Crown aria-hidden className="cycle-hero-crown size-4" strokeWidth={1.8} />
          The Game Awards
        </p>
        <h1 className="cycle-hero-title font-display mt-4 text-label">{event.title}</h1>
        {event.ceremony_at && (
          <p className="cycle-hero-description mt-2 text-subhead text-label-2">
            Cerimônia em {formatGotyCeremony(event.ceremony_at)}
          </p>
        )}
        <p className="cycle-hero-timing mt-3 inline-flex min-h-7 items-center gap-1.5 rounded-button px-3 text-footnote font-semibold">
          <Clock aria-hidden className="size-3.5" strokeWidth={2.4} />
          {gotyTiming(event)}
        </p>

        {/* The line-up keeps its height while the edition loads: nothing below moves. */}
        <div className="mt-5 w-full max-w-md">
          {main ? (
            <button
              type="button"
              onClick={onOpenMain}
              aria-label={`${caption}. Abrir Jogo do Ano`}
              className="group block w-full rounded-[calc(var(--r-card)-2px)] outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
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
                {guessers.length === 1 ? "membro palpitou" : "membros palpitaram"}
              </span>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
