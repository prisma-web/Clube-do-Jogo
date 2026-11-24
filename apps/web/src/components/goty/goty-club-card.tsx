"use client";

import { GOTY_2026_OFFICIAL_CATEGORIES, isBolaoVotingOpen } from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { ClubCard } from "@/components/club/club-cards";
import { ButtonLink } from "@/components/ui/button";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { createClient } from "@/lib/supabase/client";
import { formatGotyDeadline, useGotyClient, useGotyEdition } from "./use-goty";

/**
 * The club's GOTY on the club page, only for a club that has an edition (GOTY 2026: the legacy
 * club). The Bolão state and how many guesses the member gave; the screen is one tap away.
 */
export function GotyClubCard({ base, className }: { base: string; className?: string }) {
  const { user, isDemo } = useApp();
  const edition = useGotyEdition();
  const goty = useGotyClient();
  const event = edition.data;
  const answered = useStaleQuery<number>(
    `goty-mine:${event?.edition_year}`,
    async () => {
      if (isDemo) {
        const state = await goty.readFullState({ userId: user!.id, isDemo: true, editionYear: event!.edition_year });
        return state.bolaoVotes.filter((vote) => vote.user_id === user!.id).length;
      }
      const { count, error } = await createClient()
        .from("goty_bolao_votes")
        .select("category_id", { count: "exact", head: true })
        .eq("edition_year", event!.edition_year)
        .eq("user_id", user!.id);
      if (error) throw error;
      return count ?? 0;
    },
    Boolean(event && user),
  );
  if (!event) return null;
  const open = isBolaoVotingOpen(event);
  const total = GOTY_2026_OFFICIAL_CATEGORIES.length;
  const state =
    event.status === "results_published"
      ? "Resultados publicados"
      : open
        ? event.voting_closes_at
          ? `Palpites até ${formatGotyDeadline(event.voting_closes_at)}`
          : "Palpites abertos"
        : "Palpites encerrados";
  const headline = answered.data === undefined ? "Bolão e Seu GOTY" : `${answered.data} de ${total} palpites`;
  return (
    <ClubCard label={event.title} href={`${base}/goty`} hrefLabel="Abrir" className={className}>
      <div className="flex items-center gap-4 px-4 pb-4">
        <div className="min-w-0 flex-1">
          <p className="tabular text-headline text-label">{headline}</p>
          <p className="mt-0.5 text-subhead text-label-2">{state}</p>
        </div>
        {open && answered.data !== undefined && answered.data < total && (
          <ButtonLink href={`${base}/goty`} size="sm" className="shrink-0 px-5">
            Palpitar
          </ButtonLink>
        )}
      </div>
    </ClubCard>
  );
}
