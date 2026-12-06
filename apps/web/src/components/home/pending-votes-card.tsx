"use client";

import { ChevronRight, Zap } from "lucide-react";
import { pendingVotesMessage, votingProgressLabels, type PendingClubVotes } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useApp } from "@/components/app-provider";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { QUICK_VOTING_PARAM } from "@/lib/quick-voting";
import { clubTabHref } from "@/lib/sections";

export function PendingVotesCard() {
  const { user, isDemo, dataClient } = useApp();
  const query = useStaleQuery<PendingClubVotes[]>(
    `pending-votes:${user?.id}`,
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
          href={`${clubTabHref(club.clubSlug, "votacao")}&${QUICK_VOTING_PARAM}=1`}
          className="flex items-center gap-3 py-2.5 pl-3 pr-3 transition-colors hover:bg-fill-4"
        >
          <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-accent/15 text-accent">
            <Zap className="size-[18px]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-subhead font-semibold text-label">{pendingVotesMessage(club.pending)}</span>
            <span className="flex items-center gap-2">
              <span className="min-w-0 truncate text-footnote text-label-2">{club.clubName}</span>
              {club.total > 0 && (
                <span aria-hidden className="h-1 w-12 shrink-0 overflow-hidden rounded-full bg-fill-3">
                  <span
                    className="block h-full rounded-full bg-accent"
                    style={{ width: `${((club.total - club.pending) / club.total) * 100}%` }}
                  />
                </span>
              )}
            </span>
          </span>
          <span className="shrink-0 text-footnote font-semibold text-accent">{votingProgressLabels.quickVotingAction}</span>
          <ChevronRight aria-hidden className="size-4 shrink-0 text-label-3" />
        </Link>
      ))}
    </section>
  );
}
