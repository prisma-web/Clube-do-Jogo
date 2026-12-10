"use client";

import { ChevronRight, Zap } from "lucide-react";
import { pendingVotesCall, pendingVotesMessage, votingProgressLabels, type PendingClubVotes } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useApp } from "@/components/app-provider";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { preloadDeckChrome } from "@/lib/quick-deck-preload";
import { QUICK_VOTING_PARAM, QUICK_VOTING_START } from "@/lib/quick-voting";
import { clubTabHref } from "@/lib/sections";
import { queryKeys } from "@clube-do-jogo/data";

export function PendingVotesCard() {
  const { user, isDemo, dataClient } = useApp();
  const query = useStaleQuery<PendingClubVotes[]>(
    queryKeys.pendingVotes(user?.id),
    () => dataClient.readPendingVotes(isDemo),
    Boolean(user),
    { persist: true, staleTime: 60_000 },
  );
  const clubs = query.data ?? [];
  if (!clubs.length) return null;
  return (
    <section aria-label="Votações com jogos sem o seu voto" className="card divide-y divide-separator overflow-hidden p-0">
      {clubs.map((club) => (
        <Link
          key={club.clubId}
          href={`${clubTabHref(club.clubSlug, "votacao")}&${QUICK_VOTING_PARAM}=${QUICK_VOTING_START}`}
          onPointerDown={() => void preloadDeckChrome()}
          aria-label={`${pendingVotesMessage(club.pending)} em ${club.clubName}. ${votingProgressLabels.quickVoting}`}
          className="flex items-center gap-3 py-2.5 pl-3 pr-3 transition-colors hover:bg-fill-4"
        >
          <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-accent/15 text-accent">
            <Zap className="size-[18px]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-subhead font-semibold text-label">{pendingVotesCall(club.pending)}</span>
            <span className="line-clamp-2 text-footnote text-label-2 [overflow-wrap:anywhere]">{club.clubName}</span>
          </span>
          <ChevronRight aria-hidden className="size-4 shrink-0 text-label-3" />
        </Link>
      ))}
    </section>
  );
}
