"use client";

import { useMemo, useState } from "react";
import { useNav } from "@/hooks/use-nav-target";
import { clubStartCopy } from "@clube-do-jogo/domain";
import { useAppPick } from "@/components/app-provider";
import { ConversationCard, NextMeetingCard } from "@/components/club/club-cards";
import { CycleActions, CycleHero } from "@/components/club/cycle-hero";
import { CyclesGate } from "@/components/club/cycles-gate";
import { useClubThreadId } from "@/components/club/club-chat";
import { useCycleProgress } from "@/components/club/use-cycle-progress";
import { useClub } from "@/components/club-provider";
import { useThread } from "@/components/conversation/use-thread";
import { MeetingCreateSheet } from "@/components/meetings/meeting-sheets";
import { useMeetings } from "@/components/meetings/use-meetings";
import { RetrospectiveBanner } from "@/components/retrospective/retrospective-banner";
import { ButtonLink } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { createDataPort } from "@/lib/supabase/client";

export function NowTab({ onOpenMembers }: { onOpenMembers: () => void }) {
  const { club, clubId } = useClub();
  const { activeCycle, cycles, isAdmin } = useAppPick("activeCycle", "cycles", "isAdmin");
  const nav = useNav();
  const toast = useToast();
  const supabase = useMemo(() => createDataPort(clubId).database, [clubId]);
  const base = `/c/${club!.slug}`;
  const game = activeCycle?.game || null;
  const [createOpen, setCreateOpen] = useState(false);

  const meetings = useMeetings();
  const thread = useThread("cycle", useClubThreadId());
  const { rows, onStatus } = useCycleProgress(game?.id);
  const start = clubStartCopy({ admin: isAdmin, started: cycles.length > 0 });

  return (
    <div className="space-y-4">
      {game && activeCycle ? (
        <CycleHero
          game={game}
          cycle={activeCycle}
          rows={rows}
          onOpenProgress={onOpenMembers}
          actions={<CycleActions game={game} onStatus={onStatus} />}
        />
      ) : (
        <CyclesGate>
          <section aria-label="Jogo do ciclo" className="card flex min-h-[13rem] flex-col justify-center px-5 py-6">
            <p className="text-title3 font-display text-label">
              {start.title}
            </p>
            <p className="mt-1 max-w-md text-subhead text-label-2">
              {start.message}
            </p>
            {isAdmin && (
              <ButtonLink href={`${base}/jogos`} variant="tinted" size="sm" className="mt-4 self-start">
                Abrir catálogo
              </ButtonLink>
            )}
          </section>
        </CyclesGate>
      )}

      <RetrospectiveBanner />

      <div className="flex flex-col gap-4">
        <div className="order-2 min-w-0">
          <ConversationCard base={base} thread={thread} open={Boolean(activeCycle)} />
        </div>
        <NextMeetingCard base={base} meetings={meetings} onCreate={() => setCreateOpen(true)} />
      </div>

      {clubId && (
        <MeetingCreateSheet
          open={createOpen}
          onOpenChange={setCreateOpen}
          supabase={supabase}
          clubId={clubId}
          manager={isAdmin}
          cycle={activeCycle}
          onCreated={(created) => {
            void meetings.refetch();
            toast.show({
              message: created.status === "proposed" ? "Proposta enviada aos administradores" : "Encontro criado",
            });
            nav.push(`${base}/encontros/${created.id}`);
          }}
        />
      )}
    </div>
  );
}
