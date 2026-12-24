"use client";

import type { ClubDesktopTab } from "@clube-do-jogo/domain";
import { useAppPick } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { useClubThreadId } from "@/components/club/club-chat";
import { ConversationCard } from "@/components/club/club-cards";
import { ClubStart } from "@/components/club/club-start";
import { CyclesGate } from "@/components/club/cycles-gate";
import { MeetingsPeek } from "@/components/club/meetings-peek";
import { MonthCard } from "@/components/club/month-card";
import { ShelfPeek } from "@/components/club/shelf-peek";
import { VotingPeek } from "@/components/club/voting-peek";
import { useThread } from "@/components/conversation/use-thread";
import { RetrospectiveBanner } from "@/components/retrospective/retrospective-banner";

function ConversationPeek() {
  const { club } = useClub();
  const threadId = useClubThreadId();
  const thread = useThread("cycle", threadId);
  return <ConversationCard base={`/c/${club!.slug}`} thread={thread} open={Boolean(threadId)} />;
}

export function NowDesk({ onOpen, showConversation }: { onOpen: (tab: ClubDesktopTab) => void; showConversation: boolean }) {
  const { activeCycle } = useAppPick("activeCycle");
  const game = activeCycle?.game;
  return (
    <div className="space-y-5">
      {game ? <MonthCard key={game.id} game={game} cycle={activeCycle} onOpenProgress={() => onOpen("membros")} /> : <CyclesGate><ClubStart /></CyclesGate>}
      <div className="club-duo">
        {activeCycle && <VotingPeek month={activeCycle.month} onOpen={() => onOpen("votacao")} />}
        <MeetingsPeek onOpenAll={() => onOpen("encontros")} />
      </div>
      <RetrospectiveBanner />
      {showConversation && <ConversationPeek />}
      <ShelfPeek onOpen={() => onOpen("estante")} />
    </div>
  );
}
