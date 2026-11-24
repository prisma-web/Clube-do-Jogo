"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronRight, MessageCircle, Settings2, Trophy, UserPlus, UsersRound } from "lucide-react";
import Link from "@/components/app-link";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { useThread } from "@/components/conversation/use-thread";
import {
  DateTile,
  ChangedPill,
  MeetingStatusPill,
  RsvpButtons,
  RsvpPill,
  meetingSummaryLine,
} from "@/components/meetings/meeting-bits";
import { MeetingCreateSheet } from "@/components/meetings/meeting-sheets";
import { useMeetings } from "@/components/meetings/use-meetings";
import { Avatar, AvatarStack } from "@/components/ui/avatar";
import { Button, ButtonLink } from "@/components/ui/button";
import { ListRow, ListSection } from "@/components/ui/list";
import { Poster } from "@/components/ui/poster";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useDelayedFlag } from "@/hooks/use-delayed-flag";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { CLUB_MEMBERS_KEY, fetchClubMembers, type ClubMember } from "@/lib/club-members";
import { previewText } from "@/lib/conversation";
import { fetchRankingData, usedWouldPlayVotes } from "@/lib/data";
import { nextMeeting } from "@/lib/meetings";
import { createClient } from "@/lib/supabase/client";
import type { ProgressStatus } from "@/lib/types";
import { formatRelative } from "@/lib/when";
import { cn, formatCycle } from "@/lib/utils";

const roleLabel = { owner: "Dono", admin: "Administrador", member: "Membro" } as const;

/**
 * A hub card: a label, an optional "see all" link and a body with a reserved height, so the stack keeps its
 * shape while each part loads (docs/product-direction.md §7).
 */
function HubCard({
  label,
  href,
  hrefLabel = "Ver tudo",
  className,
  children,
}: {
  label: string;
  href?: string;
  hrefLabel?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={label} className={cn("card flex min-w-0 flex-col overflow-hidden", className)}>
      <div className="flex min-h-11 items-center justify-between gap-3 pl-4 pr-2 pt-1">
        <h2 className="text-footnote font-medium uppercase tracking-wide text-label-2">{label}</h2>
        {href && (
          <Link
            href={href}
            className="inline-flex min-h-11 items-center gap-0.5 rounded-button px-2 text-subhead font-medium text-accent-text hover:bg-fill-4"
          >
            {hrefLabel}
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** Skeleton lines that only show after 300 ms (and reserve the space meanwhile). */
function Lines({ loading, rows, children }: { loading: boolean; rows: number; children: React.ReactNode }) {
  const visible = useDelayedFlag(loading);
  if (!loading && !visible) return <>{children}</>;
  return (
    <div className={cn("space-y-3 px-4 pb-4", !visible && "invisible")} aria-hidden>
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex h-10 items-center gap-3">
          <Skeleton className="size-9 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-3 w-3/4" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function ClubHubPage() {
  const { club, clubId } = useClub();
  const { user, activeCycle, cycles, isAdmin, isDemo, voteLimit, clubRevision } = useApp();
  const router = useRouter();
  const toast = useToast();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const base = `/c/${club!.slug}`;
  const game = activeCycle?.game || null;
  const month = activeCycle?.month || null;
  const [createOpen, setCreateOpen] = useState(false);

  // Four small reads, each cached per club: meetings, the cycle conversation (the same cache the
  // conversation screen uses), members with the cycle game's progress, and the ranking (the cache the
  // ranking screen and the shell's prefetch already fill).
  const meetings = useMeetings();
  const thread = useThread("cycle", activeCycle?.id || (isDemo && month ? `demo-${month}` : null));
  const members = useStaleQuery<ClubMember[]>(
    CLUB_MEMBERS_KEY,
    () => fetchClubMembers(supabase, clubId!),
    Boolean(clubId) && !isDemo,
    { staleTime: 5 * 60_000 },
  );
  const progress = useStaleQuery<Array<{ user_id: string; status: ProgressStatus }>>(
    `hub-progress:${game?.id}`,
    async () => {
      const { data, error } = await supabase.from("game_progress").select("user_id,status").eq("game_id", game!.id);
      if (error) throw error;
      return (data || []) as Array<{ user_id: string; status: ProgressStatus }>;
    },
    Boolean(game) && !isDemo,
  );
  const ranking = useStaleQuery(
    `ranking:${month}:false:${user?.id}`,
    () => fetchRankingData(supabase, month!, user!.id, isDemo, false, clubId),
    Boolean(user && month),
    { revision: clubRevision },
  );

  const meeting = meetings.data ? nextMeeting(meetings.data) : null;
  const top = (ranking.data || []).filter((item) => item.totalPoints > 0 || item.votesCount > 0).slice(0, 3);
  const used = ranking.data ? usedWouldPlayVotes(ranking.data) : 0;
  const messages = (thread.state?.messages || []).filter((message) => !message.deleted_at).slice(-3);

  const votesLoading = Boolean(month) && ranking.data === undefined && ranking.status === "loading";
  const votesSkeleton = useDelayedFlag(votesLoading);

  const summary = useMemo(() => {
    if (!members.data || !progress.data) return null;
    const status = new Map(progress.data.map((row) => [row.user_id, row.status]));
    const finished = members.data.filter((member) => status.get(member.id) === "finished");
    const started = members.data.filter((member) => status.get(member.id) === "started");
    return { finished, started, total: members.data.length };
  }, [members.data, progress.data]);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <header className="hidden items-end justify-between gap-3 min-[900px]:flex">
        <div className="min-w-0">
          <h1 className="font-display truncate text-large-title text-label">{club!.name}</h1>
          <p className="mt-1 text-subhead text-label-2">{roleLabel[club!.role]}</p>
        </div>
        <ButtonLink href={`${base}/convites`} variant="tinted" size="sm">
          <UserPlus aria-hidden />
          Convidar
        </ButtonLink>
      </header>

      <div className="grid gap-4 min-[900px]:grid-cols-2 min-[900px]:gap-5">
        {/* Jogo do ciclo */}
        <HubCard label="Jogo do ciclo" href={`${base}/jogo-do-mes`} hrefLabel="Abrir" className="min-h-[11.5rem]">
          {game ? (
            <Link
              href={`${base}/jogo-do-mes`}
              className="flex flex-1 gap-4 px-4 pb-4 pt-1 transition-colors hover:bg-fill-4"
            >
              <Poster eager src={game.image_url} title={game.title} className="w-[5.5rem] self-start" />
              <div className="flex min-w-0 flex-1 flex-col">
                <p className="text-footnote text-label-2">{formatCycle(cycles, month!)}</p>
                <p className="font-display line-clamp-2 text-title3 text-label [overflow-wrap:anywhere]">
                  {game.title}
                </p>
                <div className="mt-auto pt-3">
                  {/* Progresso dos membros: zeraram (verde), jogando (acento), o resto ainda não começou. */}
                  <div
                    role="img"
                    aria-label={
                      summary
                        ? `${summary.finished.length} zeraram, ${summary.started.length} jogando, de ${summary.total} membros`
                        : "Progresso dos membros"
                    }
                    className="flex h-2 overflow-hidden rounded-full bg-fill-3"
                  >
                    {summary && summary.total > 0 && (
                      <>
                        <span
                          className="bg-sys-green"
                          style={{ width: `${(summary.finished.length / summary.total) * 100}%` }}
                        />
                        <span
                          className="bg-accent"
                          style={{ width: `${(summary.started.length / summary.total) * 100}%` }}
                        />
                      </>
                    )}
                  </div>
                  <div className="mt-2 flex min-h-7 items-center gap-2">
                    {summary && summary.finished.length + summary.started.length > 0 && (
                      <AvatarStack people={[...summary.finished, ...summary.started]} max={3} size="size-7" />
                    )}
                    <p className="min-w-0 truncate text-subhead text-label-2">
                      {summary
                        ? summary.finished.length + summary.started.length === 0
                          ? "Ninguém começou ainda"
                          : [
                              summary.finished.length &&
                                `${summary.finished.length} ${summary.finished.length === 1 ? "zerou" : "zeraram"}`,
                              summary.started.length && `${summary.started.length} jogando`,
                            ]
                              .filter(Boolean)
                              .join(" · ")
                        : isDemo
                          ? "Progresso do clube"
                          : " "}
                    </p>
                  </div>
                </div>
              </div>
            </Link>
          ) : (
            <div className="flex flex-1 flex-col justify-center px-4 pb-4">
              <p className="text-headline text-label">
                {isAdmin ? "Escolha o primeiro jogo do clube" : "O clube ainda não começou"}
              </p>
              <p className="mt-1 text-subhead text-label-2">
                {isAdmin
                  ? "Abra um jogo no catálogo e defina-o como jogo do clube."
                  : "Quando um administrador escolher o primeiro jogo, ele aparece aqui."}
              </p>
              {isAdmin && (
                <ButtonLink href={`${base}/jogos`} variant="tinted" size="sm" className="mt-3 self-start">
                  Abrir catálogo
                </ButtonLink>
              )}
            </div>
          )}
        </HubCard>

        {/* Próximo encontro */}
        <HubCard label="Próximo encontro" href={`${base}/encontros`} hrefLabel="Encontros" className="min-h-[11.5rem]">
          <Lines loading={meetings.data === undefined && meetings.status === "loading"} rows={2}>
            {meeting ? (
              <div className="flex flex-1 flex-col">
                <Link
                  href={`${base}/encontros/${meeting.id}`}
                  className="flex items-center gap-3 px-4 py-2 transition-colors hover:bg-fill-4"
                >
                  <DateTile date={meeting.starts_at} />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-body font-medium text-label [overflow-wrap:anywhere]">
                      {meeting.label}
                    </span>
                    <span className="mt-0.5 block truncate text-subhead text-label-2">
                      {meetingSummaryLine(meeting, true)}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    {meeting.status !== "scheduled" && <MeetingStatusPill status={meeting.status} />}
                    <ChangedPill meeting={meeting} />
                  </span>
                </Link>
                <div className="mt-auto px-4 pb-4 pt-2">
                  {meeting.status === "scheduled" ? (
                    meeting.my_rsvp ? (
                      <div className="flex min-h-11 items-center justify-between gap-3">
                        <span className="flex items-center gap-2 text-subhead text-label-2">
                          Sua resposta <RsvpPill status={meeting.my_rsvp} />
                        </span>
                        <ButtonLink href={`${base}/encontros/${meeting.id}`} variant="plain" size="sm">
                          Alterar
                        </ButtonLink>
                      </div>
                    ) : (
                      <RsvpButtons
                        size="sm"
                        value={null}
                        onChange={(status) => void meetings.answer(meeting, status)}
                      />
                    )
                  ) : (
                    <div className="flex min-h-11 items-center justify-between gap-3">
                      <p className="min-w-0 text-subhead text-label-2">
                        {meeting.option_count
                          ? `${meeting.option_count} ${meeting.option_count === 1 ? "sugestão" : "sugestões"} · você marcou ${meeting.my_vote_count}`
                          : "Ainda sem sugestões de data."}
                      </p>
                      <ButtonLink href={`${base}/encontros/${meeting.id}`} variant="tinted" size="sm">
                        {meeting.option_count ? "Votar" : "Sugerir"}
                      </ButtonLink>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-1 flex-col justify-center px-4 pb-4">
                <p className="text-headline text-label">
                  {meetings.status === "error" && !meetings.data
                    ? "Não foi possível carregar"
                    : "Nenhum encontro marcado"}
                </p>
                <p className="mt-1 text-subhead text-label-2">
                  {isAdmin
                    ? "Crie um e deixe o clube votar nas datas."
                    : "Proponha um: os admins aprovam e o clube vota."}
                </p>
                <Button variant="tinted" size="sm" className="mt-3 self-start" onClick={() => setCreateOpen(true)}>
                  <CalendarDays aria-hidden />
                  {isAdmin ? "Novo encontro" : "Propor encontro"}
                </Button>
              </div>
            )}
          </Lines>
        </HubCard>

        {/* Votação aberta + top 3 */}
        <HubCard label="Votação do próximo jogo" href={`${base}/ranking`} hrefLabel="Votar" className="min-h-[7.5rem]">
          <div className="flex flex-1 items-center gap-4 px-4 pb-4">
            {votesLoading ? (
              // The sentence depends on the ranking: until it arrives the space is kept (a skeleton after 300 ms).
              <div aria-hidden className={cn("min-w-0 flex-1", !votesSkeleton && "invisible")}>
                <div className="text-headline">
                  <Skeleton className="inline-block h-[0.8lh] w-44 max-w-full align-middle" />
                </div>
                <div className="mt-0.5 min-h-[2lh] text-subhead">
                  <Skeleton className="inline-block h-[0.8lh] w-56 max-w-full align-middle" />
                </div>
              </div>
            ) : (
              <div className="min-w-0 flex-1">
                {/* One line for the count and two reserved for the hint: the card keeps its height whatever the font or the answer. */}
                <p className="truncate text-headline text-label">
                  {!month
                    ? "Abre com o primeiro ciclo"
                    : voteLimit === null || !ranking.data
                      ? "Vote no próximo jogo"
                      : `${Math.max(0, voteLimit - used)} de ${voteLimit} ${voteLimit === 1 ? "voto disponível" : "votos disponíveis"}`}
                </p>
                <p className="mt-0.5 line-clamp-2 min-h-[2lh] text-subhead text-label-2">
                  {voteLimit !== null && ranking.data && used >= voteLimit
                    ? "Remova um “Jogaria” no ranking para trocar."
                    : "“Jogaria” vale +1, “Não jogaria” vale −1."}
                </p>
              </div>
            )}
            {voteLimit !== null && voteLimit <= 10 && (
              <div
                role="img"
                aria-label={ranking.data ? `${used} de ${voteLimit} votos usados` : "Votos"}
                className={cn("flex shrink-0 gap-1.5", votesLoading && "invisible")}
              >
                {Array.from({ length: voteLimit }).map((_, index) => (
                  <span
                    key={index}
                    className={cn(
                      "size-3 rounded-full",
                      ranking.data && index < used ? "bg-accent" : "shadow-[inset_0_0_0_1.5px_var(--label-3)]",
                    )}
                  />
                ))}
              </div>
            )}
          </div>
        </HubCard>

        <HubCard label="Ranking" href={`${base}/ranking`} className="min-h-[13.5rem]">
          <Lines loading={Boolean(month) && ranking.data === undefined && ranking.status === "loading"} rows={3}>
            {top.length ? (
              <ol className="pb-2">
                {top.map((item, index) => (
                  <li key={item.game.id}>
                    <Link
                      href={`/jogos/${item.game.id}`}
                      className="flex min-h-14 items-center gap-3 px-4 py-1.5 transition-colors hover:bg-fill-4"
                    >
                      <span className="tabular w-5 shrink-0 text-center text-headline text-label-2">{index + 1}</span>
                      <Poster thumb src={item.game.image_url} title={item.game.title} className="w-9" />
                      <span className="min-w-0 flex-1 truncate text-body text-label">{item.game.title}</span>
                      <span className="tabular shrink-0 text-subhead font-semibold text-label">
                        {item.totalPoints > 0 ? `+${item.totalPoints}` : item.totalPoints}
                        <span className="font-normal text-label-2"> pts</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="flex flex-1 items-center gap-3 px-4 pb-4">
                <Trophy aria-hidden className="size-8 shrink-0 text-label-3" strokeWidth={1.5} />
                <p className="text-subhead text-label-2">
                  {ranking.status === "error" && !ranking.data
                    ? "Não foi possível carregar o ranking."
                    : "Nenhum jogo votado ainda. Sugira jogos pelo Explorar e vote no ranking."}
                </p>
              </div>
            )}
          </Lines>
        </HubCard>

        {/* Últimas mensagens */}
        <HubCard
          label="Conversa"
          href={`${base}/conversa`}
          hrefLabel="Abrir"
          className="min-h-[13.5rem] min-[900px]:col-span-2"
        >
          <Lines loading={Boolean(activeCycle) && !thread.state && thread.status === "loading"} rows={3}>
            {messages.length ? (
              <ul className="pb-2">
                {messages.map((message) => (
                  <li key={message.id}>
                    <Link
                      href={`${base}/conversa`}
                      className="flex min-h-14 items-start gap-3 px-4 py-2 transition-colors hover:bg-fill-4"
                    >
                      <Avatar
                        src={message.author.avatar_url}
                        crop={message.author.avatar_crop}
                        name={message.author.name}
                        className="mt-0.5 size-9 text-[11px]"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-2">
                          <span className="truncate text-subhead font-medium text-label">{message.author.name}</span>
                          <span className="tabular shrink-0 text-caption text-label-2">
                            {formatRelative(message.created_at)}
                          </span>
                        </span>
                        <span className="line-clamp-2 text-subhead text-label-2 [overflow-wrap:anywhere]">
                          {previewText(message.body, 160)}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex flex-1 items-center gap-3 px-4 pb-4">
                <MessageCircle aria-hidden className="size-8 shrink-0 text-label-3" strokeWidth={1.5} />
                <p className="text-subhead text-label-2">
                  {!activeCycle
                    ? "A conversa começa junto com o primeiro ciclo."
                    : thread.status === "error" && !thread.state
                      ? "Não foi possível carregar a conversa."
                      : "Nenhuma mensagem ainda. Comece a conversa sobre o jogo do ciclo."}
                </p>
              </div>
            )}
          </Lines>
        </HubCard>
      </div>

      <ListSection title="Clube">
        <ListRow leading={<CalendarDays className="size-5" />} title="Encontros" href={`${base}/encontros`} />
        <ListRow
          leading={<UsersRound className="size-5" />}
          title="Membros"
          trailing={members.data ? <span className="tabular">{members.data.length}</span> : undefined}
          href={`${base}/membros`}
        />
        <ListRow leading={<UserPlus className="size-5" />} title="Convites" href={`${base}/convites`} />
        <ListRow
          leading={<Settings2 className="size-5" />}
          title="Configurações do clube"
          href={`${base}/configuracoes`}
        />
      </ListSection>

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
