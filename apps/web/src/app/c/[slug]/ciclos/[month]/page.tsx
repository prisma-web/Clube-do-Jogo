"use client";

import { useEffect, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import { CalendarX2 } from "lucide-react";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { ClubCard } from "@/components/club/club-cards";
import { CycleHero } from "@/components/club/cycle-hero";
import { Conversation } from "@/components/conversation/conversation";
import { CycleNoteSnapshots } from "@/components/notes/cycle-note-snapshots";
import { ProgressList, ProgressSummaryLine, useClassProgress } from "@/components/progress-list";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { BackLink, Page } from "@/components/ui/page";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { CLUB_MEMBERS_KEY, fetchClubMembers, type ClubMember } from "@/lib/club-members";
import { createClient } from "@/lib/supabase/client";

/**
 * A closed cycle, as it was when it ended: its game, the class's final progress (the closing snapshot), the
 * conversation (read-only) and the member's own notes saved at closing. The open cycle lives on the club
 * page, so its month leads there.
 */
export default function CyclePage() {
  const { month } = useParams<{ month: string }>();
  const { club, clubId } = useClub();
  const { cycles, isDemo } = useApp();
  const router = useRouter();
  const base = `/c/${club!.slug}`;
  const cycle = cycles.find((item) => item.month === month) || null;
  const open = cycle?.status === "active";
  const game = cycle?.game || null;
  const progress = useClassProgress(open ? null : game?.id, month);
  // Only to reserve the class list's height while the snapshot loads (the same cache as the club page).
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const members = useStaleQuery<ClubMember[]>(
    CLUB_MEMBERS_KEY,
    () => fetchClubMembers(supabase, clubId!),
    Boolean(clubId) && !isDemo,
    { staleTime: 5 * 60_000 },
  );
  useEffect(() => {
    if (open) router.replace(base);
  }, [base, open, router]);

  if (open) return <div className="min-h-[70svh]" />;
  if (!cycle || !game)
    return (
      <Page>
        <BackLink fallbackHref={`${base}/ciclos`} label="Ciclos" />
        <EmptyState
          icon={<CalendarX2 />}
          title="Ciclo não encontrado"
          message="Este ciclo não existe neste clube ou ainda não teve um jogo definido."
          action={<ButtonLink href={`${base}/ciclos`}>Ver ciclos anteriores</ButtonLink>}
        />
      </Page>
    );

  const threadId = cycle.id || (isDemo ? `demo-${month}` : null);
  return (
    <Page width="lg">
      <div className="-mb-3">
        <BackLink fallbackHref={`${base}/ciclos`} label="Ciclos" />
      </div>
      <CycleHero game={game} cycle={cycle} past rows={progress.data} progressHref="#progresso" headingLevel={1} />
      {/* Phone: progress, conversation, notes. Desktop: the conversation on the wide column. */}
      <div className="flex flex-col gap-6 min-[900px]:grid min-[900px]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] min-[900px]:items-start min-[900px]:gap-5">
        <section aria-label="Conversa do ciclo" className="card order-2 min-w-0 px-4 pb-4 pt-1 min-[900px]:order-none">
          {threadId ? (
            <Conversation
              key={threadId}
              kind="cycle"
              threadId={threadId}
              readOnly
              readOnlyNote="Ciclo encerrado: a conversa fica só para leitura."
              emptyMessage="Ninguém escreveu na conversa deste ciclo."
            />
          ) : (
            <p className="py-4 text-subhead text-label-2">Este ciclo não teve conversa.</p>
          )}
        </section>
        <div className="contents min-[900px]:flex min-[900px]:flex-col min-[900px]:gap-5">
          <ClubCard id="progresso" label="Progresso final do clube" className="order-1 min-h-[12rem] min-[900px]:order-none">
            <ProgressSummaryLine rows={progress.data} />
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
