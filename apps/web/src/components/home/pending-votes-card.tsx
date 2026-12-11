"use client";

import { ChevronRight, Zap } from "lucide-react";
import { usePendingVotes } from "@clube-do-jogo/client";
import { pendingVotesCall, pendingVotesMessage, quickVotingHref, votingProgressLabels } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { preloadDeckChrome } from "@/lib/quick-deck-preload";

export function PendingVotesCard() {
  const query = usePendingVotes();
  const clubs = query.data ?? [];
  if (!clubs.length) return null;
  return (
    <section aria-label="Votações com jogos sem o seu voto" className="card divide-y divide-separator overflow-hidden p-0">
      {clubs.map((club) => (
        <Link
          key={club.clubId}
          href={quickVotingHref(club.clubSlug)}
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
