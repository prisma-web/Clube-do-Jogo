"use client";

import { useMemo } from "react";
import { Zap } from "lucide-react";
import {
  allVoted,
  clubDesktopLabels,
  pendingVotesMessage,
  rankingGroups,
  rankingViewsFor,
  votesHidden,
  votesLocked,
  votingProgress,
  votingProgressLabels,
  secretVotingLabels,
} from "@clube-do-jogo/domain";
import { useRanking } from "@clube-do-jogo/client";
import { Button } from "@/components/ui/button";
import { COVER_ROW, CoverRow } from "@/components/ui/cover-card";
import { Skeleton } from "@/components/ui/skeleton";
import { useVotePrivacy } from "@/hooks/use-vote-privacy";
import { prepareQuickVoting, requestQuickVoting, useQuickVotingPreparing } from "@/lib/quick-voting";
import { shiftMonth } from "@/lib/utils";

export function VotingPeek({ month, onOpen }: { month: string; onOpen: () => void }) {
  const { privacy, loading: privacyLoading } = useVotePrivacy(shiftMonth(month, 1));
  const query = useRanking(month, false, true);
  const preparing = useQuickVotingPreparing();
  const hidden = votesHidden(privacy);
  const locked = votesLocked(privacy);
  const ranking = useMemo(() => query.data ?? [], [query.data]);
  const covers = useMemo(
    () =>
      rankingGroups(ranking, rankingViewsFor({ hidden, locked })[0])
        .flatMap((group) => group.items)
        .slice(0, COVER_ROW)
        .map((item) => item.game),
    [hidden, locked, ranking],
  );
  if (query.error && !query.data) return null;
  if (!query.data || privacyLoading) return <Skeleton className="voting-peek min-h-[15rem] rounded-card" />;
  const progress = votingProgress(ranking);
  const empty = ranking.length === 0;
  const canVote = !locked && progress.pending > 0;
  const line = locked
    ? secretVotingLabels.revealedTitle
    : empty
      ? "Nenhum jogo ainda"
      : allVoted(progress)
        ? votingProgressLabels.allVotedTitle
        : pendingVotesMessage(progress.pending);
  return (
    <section aria-label={clubDesktopLabels.voting} className="voting-peek card">
      {!empty && <CoverRow covers={covers} className="voting-peek-covers" />}
      <div className="flex flex-1 items-center gap-4 px-[1.125rem] py-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-headline text-label">
            <button type="button" onClick={onOpen} className="text-left after:absolute after:inset-0 after:rounded-[inherit]">
              {clubDesktopLabels.voting}
            </button>
          </h2>
          <p className="mt-0.5 text-subhead text-label-2">{line}</p>
        </div>
        {canVote ? (
          <Button
            size="sm"
            loading={preparing}
            onPointerDown={prepareQuickVoting}
            onClick={() => requestQuickVoting()}
            onFullCharge={() => requestQuickVoting("heavy")}
            className="z-10 h-9 px-4"
          >
            <Zap aria-hidden />
            {clubDesktopLabels.vote}
          </Button>
        ) : (
          <Button size="sm" variant="gray" onClick={onOpen} className="relative z-10 h-9 px-4">
            {locked ? clubDesktopLabels.openResult : empty ? clubDesktopLabels.addGame : clubDesktopLabels.openVoting}
          </Button>
        )}
      </div>
    </section>
  );
}
