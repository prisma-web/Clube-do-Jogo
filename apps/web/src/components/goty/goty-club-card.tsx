"use client";

import { queryKeys, type GotyCardData } from "@clube-do-jogo/data";
import {
  GOTY_2026_OFFICIAL_CATEGORIES,
  GOTY_PATH,
  gotyCardSummary,
  gotyCopy,
  gotyGamePageId,
  gotyPhase,
  gotyTiming,
} from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useApp } from "@/components/app-provider";
import { ButtonLink } from "@/components/ui/button";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { cn } from "@/lib/utils";
import { NomineeArt } from "./goty-art";
import { useGotyClient, useGotyEdition } from "./use-goty";

export function GotyClubCard() {
  const { user, isDemo } = useApp();
  const edition = useGotyEdition();
  const goty = useGotyClient();
  const event = edition.data;
  const data = useStaleQuery<GotyCardData>(
    queryKeys.gotyCard(event?.edition_year),
    () => goty.readCard({ userId: user!.id, isDemo, editionYear: event!.edition_year }),
    Boolean(event && user),
  );
  if (!event) return null;
  const phase = gotyPhase(event);
  const total = GOTY_2026_OFFICIAL_CATEGORIES.length;
  const answered = data.data?.answered;
  const summary = gotyCardSummary(phase, answered, total);
  const lineup = data.data?.nominees.slice(0, 6) ?? [];
  return (
    <section
      aria-label={event.title}
      className={cn("card flex min-w-0 flex-col overflow-hidden", phase !== "open" && "order-last")}
    >
      <div className="relative px-4 pb-3 pt-4 transition-colors hover:bg-fill-4">
        <Link href={GOTY_PATH} className="flex items-center justify-between gap-3 after:absolute after:inset-0">
          <span className="text-headline text-label">{event.title}</span>
          <span className="text-footnote text-label-2">{gotyCopy.ceremonyHost}</span>
          <span className="sr-only">{gotyCopy.cardOpenLabel}</span>
        </Link>
        <span className="mt-3 grid grid-cols-6 gap-1.5">
          {lineup.length
            ? lineup.map((nominee) => {
                const gameId = gotyGamePageId(nominee.game_id);
                return (
                  <NomineeArt
                    key={nominee.id}
                    title={nominee.title}
                    imageUrl={nominee.image_url}
                    kind={nominee.nominee_kind}
                    gameId={gameId}
                    compact
                    className={cn("rounded-[6px]", gameId ? "relative z-[1]" : "pointer-events-none")}
                  />
                );
              })
            : Array.from({ length: 6 }).map((_, index) => <span key={index} aria-hidden className="aspect-[3/4] rounded-[6px] bg-fill-4" />)}
        </span>
      </div>
      <div className="flex items-center gap-4 px-4 pb-4">
        <div className="min-w-0 flex-1">
          <p className="tabular text-body font-medium text-label">
            {summary.line}
          </p>
          <p className="mt-0.5 truncate text-subhead text-label-2">{gotyTiming(event)}</p>
        </div>
        {summary.primary ? (
          <ButtonLink href={GOTY_PATH} size="sm" className="shrink-0 px-5">
            {summary.action}
          </ButtonLink>
        ) : (
          <ButtonLink href={GOTY_PATH} size="sm" variant="tinted" className="shrink-0 px-4">
            {summary.action}
          </ButtonLink>
        )}
      </div>
    </section>
  );
}
