"use client";

import { useEffect } from "react";
import { useParams } from "next/navigation";
import { useNav } from "@/hooks/use-nav-target";
import { CalendarX2 } from "lucide-react";
import { useAppPick } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { ClubCard } from "@/components/club/club-cards";
import { CyclesGate } from "@/components/club/cycles-gate";
import { CycleHero } from "@/components/club/cycle-hero";
import { Conversation } from "@/components/conversation/conversation";
import { MonthClosingPost } from "@/components/month-closing";
import { CycleNoteSnapshots } from "@/components/notes/cycle-note-snapshots";
import { ProgressList, ProgressSummary, useClassProgress, useViewerFinishedGameIds } from "@/components/progress-list";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { BackLink, Page } from "@/components/ui/page";
import { clubHomeHref, clubTabHref } from "@/lib/sections";
import { useClubMembers, useCycleArt } from "@clube-do-jogo/client";

export default function CyclePage() {
  const { month } = useParams<{ month: string }>();
  const { club } = useClub();
  const { cycles, isDemo } = useAppPick("cycles", "isDemo");
  const nav = useNav();
  const base = clubHomeHref(club!.slug);
  const shelf = clubTabHref(club!.slug, "estante");
  const cycle = cycles.find((item) => item.month === month) || null;
  const open = cycle?.status === "active";
  const art = useCycleArt(month, cycle?.status === "closed");
  const game = cycle?.game ? { ...cycle.game, ...art.data } : null;
  const progress = useClassProgress(open ? null : game?.id, month);
  const finishedGameIds = useViewerFinishedGameIds(game?.id);
  const members = useClubMembers(false, { staleTime: 5 * 60_000 });
  useEffect(() => {
    if (open) nav.replace(base);
  }, [base, open, nav]);

  if (open) return <div className="min-h-[70svh]" />;
  if (!cycle || !game)
    return (
      <Page>
        <BackLink fallbackHref={shelf} label="Estante" />
        <CyclesGate>
          <EmptyState
            icon={<CalendarX2 />}
            title="Ciclo não encontrado"
            message="Este ciclo não existe neste clube ou ainda não teve um jogo definido."
            action={<ButtonLink href={shelf}>Ver a estante</ButtonLink>}
          />
        </CyclesGate>
      </Page>
    );

  const threadId = cycle.id || (isDemo ? `demo-${month}` : null);
  return (
    <Page width="lg">
      <div className="-mb-3">
        <BackLink fallbackHref={shelf} label="Estante" />
      </div>
      <CycleHero game={game} cycle={cycle} past artPending={art.isLoading} rows={progress.data} progressHref="#progresso" headingLevel={1} />
      <MonthClosingPost month={month} />
      <div className="flex flex-col gap-6 min-[900px]:grid min-[900px]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] min-[900px]:items-start min-[900px]:gap-5">
        <section aria-label="Conversa do ciclo" className="order-2 min-w-0 min-[900px]:order-none">
          {threadId ? (
            <Conversation
              key={threadId}
              kind="cycle"
              threadId={threadId}
              readOnly
              viewerFinishedGameIds={finishedGameIds}
              readOnlyNote="Ciclo encerrado: a conversa fica só para leitura."
              emptyMessage="Ninguém escreveu na conversa deste ciclo."
            />
          ) : (
            <p className="py-4 text-subhead text-label-2">Este ciclo não teve conversa.</p>
          )}
        </section>
        <div className="contents min-[900px]:flex min-[900px]:flex-col min-[900px]:gap-5">
          <ClubCard id="progresso" label="Progresso final do clube" className="order-1 min-h-[12rem] min-[900px]:order-none">
            <ProgressSummary rows={progress.data} className="px-4 pb-2" />
            <div className="pb-1">
              <ProgressList gameId={game.id} snapshotMonth={month} expected={members.data?.length} />
            </div>
          </ClubCard>
          <ClubCard label="Suas anotações do ciclo" className="order-3 min-h-[9rem] min-[900px]:order-none">
            <div className="px-4 pb-4">
              <CycleNoteSnapshots game={game} month={month} />
            </div>
          </ClubCard>
        </div>
      </div>
    </Page>
  );
}
