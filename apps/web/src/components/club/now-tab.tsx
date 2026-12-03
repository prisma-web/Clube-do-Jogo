"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { GameStatus } from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { ConversationCard, NextMeetingCard } from "@/components/club/club-cards";
import { CycleActions, CycleHero } from "@/components/club/cycle-hero";
import { useClub } from "@/components/club-provider";
import { useThread } from "@/components/conversation/use-thread";
import { GotyClubCard } from "@/components/goty/goty-club-card";
import { MeetingCreateSheet } from "@/components/meetings/meeting-sheets";
import { useMeetings } from "@/components/meetings/use-meetings";
import { useClassProgress, type ClassProgressRow } from "@/components/progress-list";
import { RetrospectiveBanner } from "@/components/retrospective/retrospective-banner";
import { ButtonLink } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { createClient } from "@/lib/supabase/client";
import type { ProgressStatus } from "@/lib/types";

function projected(status: GameStatus | null): ProgressStatus | null {
  if (status === "playing" || status === "paused") return "started";
  if (status === "finished" || status === "completed") return "finished";
  return null;
}

export function NowTab({ onOpenMembers }: { onOpenMembers: () => void }) {
  const { club, clubId } = useClub();
  const { user, activeCycle, isAdmin, isDemo } = useApp();
  const router = useRouter();
  const toast = useToast();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const base = `/c/${club!.slug}`;
  const game = activeCycle?.game || null;
  const month = activeCycle?.month || null;
  const [createOpen, setCreateOpen] = useState(false);
  const [diaryStatus, setDiaryStatus] = useState<{ gameId: string; status: GameStatus | null } | null>(null);
  const lastStatus = useRef(diaryStatus);

  const meetings = useMeetings();
  const thread = useThread("cycle", activeCycle?.id || (isDemo && month ? `demo-${month}` : null));
  const progress = useClassProgress(game?.id);
  const mine = diaryStatus && diaryStatus.gameId === game?.id ? projected(diaryStatus.status) : null;
  const rows: ClassProgressRow[] | undefined =
    progress.data && mine
      ? progress.data.map((row) => (row.user_id === user?.id ? { ...row, status: mine } : row))
      : progress.data;

  return (
    <div className="space-y-4 min-[900px]:space-y-5">
      {game && activeCycle ? (
        <CycleHero
          game={game}
          cycle={activeCycle}
          rows={rows}
          onOpenProgress={onOpenMembers}
          actions={
            <CycleActions
              game={game}
              onStatus={(status) => {
                const previous = lastStatus.current;
                lastStatus.current = { gameId: game.id, status };
                setDiaryStatus(lastStatus.current);
                if (previous && previous.gameId === game.id && previous.status !== status)
                  window.setTimeout(() => void progress.refresh(), 800);
              }}
              onLogged={() => window.setTimeout(() => void progress.refresh(), 800)}
            />
          }
        />
      ) : (
        <section aria-label="Jogo do ciclo" className="card flex min-h-[13rem] flex-col justify-center px-5 py-6">
          <p className="text-title3 font-display text-label">
            {isAdmin ? "Escolha o primeiro jogo do clube" : "O clube ainda não começou"}
          </p>
          <p className="mt-1 max-w-md text-subhead text-label-2">
            {isAdmin
              ? "Abra um jogo no catálogo e defina-o como jogo do clube. A conversa e a votação abrem junto."
              : "Quando um administrador escolher o primeiro jogo, ele aparece aqui."}
          </p>
          {isAdmin && (
            <ButtonLink href={`${base}/jogos`} variant="tinted" size="sm" className="mt-4 self-start">
              Abrir catálogo
            </ButtonLink>
          )}
        </section>
      )}

      <RetrospectiveBanner />

      <div className="flex flex-col gap-4 min-[900px]:grid min-[900px]:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] min-[900px]:items-start min-[900px]:gap-5">
        <div className="order-2 min-w-0 min-[900px]:order-none">
          <ConversationCard base={base} thread={thread} open={Boolean(activeCycle)} />
        </div>
        <div className="flex min-w-0 flex-col gap-4 min-[900px]:gap-5">
          <GotyClubCard base={base} />
          <NextMeetingCard base={base} meetings={meetings} onCreate={() => setCreateOpen(true)} />
        </div>
      </div>

      {clubId && (
        <MeetingCreateSheet
          open={createOpen}
          onOpenChange={setCreateOpen}
          supabase={supabase}
          clubId={clubId}
          manager={isAdmin}
          gameTitle={game?.title}
          onCreated={(created) => {
            void meetings.refresh();
            toast.show({
              message: created.status === "proposed" ? "Proposta enviada aos administradores" : "Encontro criado",
            });
            router.push(`${base}/encontros/${created.id}`);
          }}
        />
      )}
    </div>
  );
}
