"use client";

import { useSearchParams } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { useAppPick } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { CyclesGate } from "@/components/club/cycles-gate";
import { Conversation } from "@/components/conversation/conversation";
import { useViewerFinishedGameIds } from "@/components/progress-list";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Page, PageHeader } from "@/components/ui/page";
import { formatCycle } from "@/lib/utils";

export default function ConversationPage() {
  const { club } = useClub();
  const { activeCycle, cycles, isDemo } = useAppPick("activeCycle", "cycles", "isDemo");
  const write = useSearchParams().get("escrever") === "1";
  const hub = `/c/${club!.slug}`;
  const threadId = activeCycle?.id || (isDemo && activeCycle ? `demo-${activeCycle.month}` : null);
  const finishedGameIds = useViewerFinishedGameIds(activeCycle?.game_id);
  if (!activeCycle || !threadId)
    return (
      <Page>
        <PageHeader title="Conversa" back={hub} backLabel={club!.name} />
        <CyclesGate>
          <EmptyState
            icon={<MessageCircle />}
            title="Ainda não há conversa"
            message="A conversa começa junto com o primeiro ciclo do clube."
            action={<ButtonLink href={hub}>Voltar ao clube</ButtonLink>}
          />
        </CyclesGate>
      </Page>
    );
  const game = activeCycle.game?.title;
  return (
    <Page>
      <Conversation
        key={threadId}
        kind="cycle"
        threadId={threadId}
        startAtEnd
        autoFocus={write}
        viewerFinishedGameIds={finishedGameIds}
        emptyMessage={game ? `Comece a conversa sobre ${game}.` : undefined}
        header={(menu) => (
          <PageHeader
            className="mb-4"
            title="Conversa"
            subtitle={[game, formatCycle(cycles, activeCycle.month)].filter(Boolean).join(" · ")}
            back={hub}
            backLabel={club!.name}
            trailing={menu}
          />
        )}
      />
    </Page>
  );
}
