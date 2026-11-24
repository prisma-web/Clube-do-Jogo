"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, History, Settings2, UserPlus, UsersRound } from "lucide-react";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { ClubMark } from "@/components/club/club-mark";
import { ClubCard, ConversationCard, NextMeetingCard, VotingCard } from "@/components/club/club-cards";
import { GotyClubCard } from "@/components/goty/goty-club-card";
import { CycleActions, CycleHero } from "@/components/club/cycle-hero";
import { useThread } from "@/components/conversation/use-thread";
import { MeetingCreateSheet } from "@/components/meetings/meeting-sheets";
import { useMeetings } from "@/components/meetings/use-meetings";
import { ProgressList, ProgressSummaryLine, useClassProgress, type ClassProgressRow } from "@/components/progress-list";
import { ButtonLink } from "@/components/ui/button";
import { ListRow, ListSection } from "@/components/ui/list";
import { useToast } from "@/components/ui/toast";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { CLUB_MEMBERS_KEY, fetchClubMembers, type ClubMember } from "@/lib/club-members";
import { fetchRankingData } from "@/lib/data";
import { createClient } from "@/lib/supabase/client";
import type { ProgressStatus } from "@/lib/types";
import type { GameStatus } from "@clube-do-jogo/domain";

const roleLabel = { owner: "Dono", admin: "Administrador", member: "Membro" } as const;

/** How a diary status shows in the club (the same mapping the database projection uses). */
function projected(status: GameStatus | null): ProgressStatus | null {
  if (status === "playing" || status === "paused") return "started";
  if (status === "finished" || status === "completed") return "finished";
  return null;
}

/**
 * The club on one scrolling page: the cycle's game as the hero, then the next meeting, the conversation,
 * the vote on the next game, the class's progress and the rest of the club. Whatever needs room has its own
 * page (conversation, voting, meetings, past cycles); nothing here is a tab.
 */
export default function ClubPage() {
  const { club, clubId } = useClub();
  const { user, activeCycle, cycles, isAdmin, isDemo, clubRevision } = useApp();
  const router = useRouter();
  const toast = useToast();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const base = `/c/${club!.slug}`;
  const game = activeCycle?.game || null;
  const month = activeCycle?.month || null;
  const [createOpen, setCreateOpen] = useState(false);
  const [diaryStatus, setDiaryStatus] = useState<{ gameId: string; status: GameStatus | null } | null>(null);
  const lastStatus = useRef(diaryStatus);

  // Small reads, each cached per club: meetings, the cycle conversation (the cache the conversation page
  // uses), the class's progress, members and the ranking (the cache the voting page and the shell's
  // prefetch already fill).
  const meetings = useMeetings();
  const thread = useThread("cycle", activeCycle?.id || (isDemo && month ? `demo-${month}` : null));
  const progress = useClassProgress(game?.id);
  const members = useStaleQuery<ClubMember[]>(
    CLUB_MEMBERS_KEY,
    () => fetchClubMembers(supabase, clubId!),
    Boolean(clubId) && !isDemo,
    { staleTime: 5 * 60_000 },
  );
  const ranking = useStaleQuery(
    `ranking:${month}:false:${user?.id}`,
    () => fetchRankingData(supabase, month!, user!.id, isDemo, false, clubId),
    Boolean(user && month),
    { revision: clubRevision },
  );

  // The member's own ring follows their diary at once; the database projects it for everyone else.
  const mine = diaryStatus && diaryStatus.gameId === game?.id ? projected(diaryStatus.status) : null;
  const rows: ClassProgressRow[] | undefined =
    progress.data && mine
      ? progress.data.map((row) => (row.user_id === user?.id ? { ...row, status: mine } : row))
      : progress.data;
  const pastCycles = cycles.filter((cycle) => cycle.status === "closed").length;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <h1 className="sr-only min-[900px]:hidden">{club!.name}</h1>
      <header className="hidden items-end justify-between gap-3 min-[900px]:flex">
        <div className="flex min-w-0 items-center gap-3.5">
          <ClubMark club={club!} className="size-14 text-title3" />
          <div className="min-w-0">
            <h1 className="font-display truncate text-large-title text-label">{club!.name}</h1>
            <p className="mt-1 text-subhead text-label-2">{roleLabel[club!.role]}</p>
          </div>
        </div>
        <ButtonLink href={`${base}/convites`} variant="tinted" size="sm">
          <UserPlus aria-hidden />
          Convidar
        </ButtonLink>
      </header>

      {game && activeCycle ? (
        <CycleHero
          game={game}
          cycle={activeCycle}
          rows={rows}
          progressHref="#progresso"
          actions={
            <CycleActions
              game={game}
              onStatus={(status) => {
                // A change made here (not the first read) is projected by the database: reload the class.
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

      {/* Phone: one column in reading order (encontro, conversa, votação, progresso, mais). Desktop: the
          conversation and the class on the wide column, the shorter cards beside them. */}
      <div className="flex flex-col gap-6 min-[900px]:grid min-[900px]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] min-[900px]:items-start min-[900px]:gap-5">
        <div className="contents min-[900px]:flex min-[900px]:flex-col min-[900px]:gap-5">
          <ConversationCard base={base} thread={thread} open={Boolean(activeCycle)} className="order-2 min-[900px]:order-none" />
          {game && (
            <ClubCard
              id="progresso"
              label="Progresso do clube"
              className="order-4 min-h-[12rem] min-[900px]:order-none"
            >
              <ProgressSummaryLine rows={rows} />
              <div className="pb-1">
                <ProgressList gameId={game.id} expected={members.data?.length} />
              </div>
            </ClubCard>
          )}
        </div>
        <div className="contents min-[900px]:flex min-[900px]:flex-col min-[900px]:gap-5">
          <NextMeetingCard
            base={base}
            meetings={meetings}
            onCreate={() => setCreateOpen(true)}
            className="order-1 min-[900px]:order-none"
          />
          <VotingCard
            base={base}
            ranking={ranking.data}
            rankingStatus={ranking.status}
            month={month}
            className="order-3 min-[900px]:order-none"
          />
          <GotyClubCard base={base} className="order-3 min-[900px]:order-none" />
          <ListSection title="Mais" className="order-5 min-[900px]:order-none">
            <ListRow
              leading={<History className="size-5" />}
              title="Ciclos anteriores"
              trailing={pastCycles ? <span className="tabular">{pastCycles}</span> : undefined}
              href={`${base}/ciclos`}
            />
            <ListRow leading={<CalendarDays className="size-5" />} title="Encontros" href={`${base}/encontros`} />
            <ListRow
              leading={<UsersRound className="size-5" />}
              title="Membros"
              trailing={members.data ? <span className="tabular">{members.data.length}</span> : undefined}
              href={`${base}/membros`}
            />
            <ListRow leading={<UserPlus className="size-5" />} title="Convites" href={`${base}/convites`} />
            <ListRow leading={<Settings2 className="size-5" />} title="Ajustes do clube" href={`${base}/configuracoes`} />
          </ListSection>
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
