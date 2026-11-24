"use client";

import { CalendarDays, ChevronRight, MessageCircle, Trophy } from "lucide-react";
import Link from "@/components/app-link";
import { useApp } from "@/components/app-provider";
import type { useThread } from "@/components/conversation/use-thread";
import {
  ChangedPill,
  DateTile,
  MeetingStatusPill,
  RsvpButtons,
  RsvpPill,
  meetingSummaryLine,
} from "@/components/meetings/meeting-bits";
import type { useMeetings } from "@/components/meetings/use-meetings";
import { PersonAvatar, PersonLink } from "@/components/person-link";
import { Avatar } from "@/components/ui/avatar";
import { Button, ButtonLink } from "@/components/ui/button";
import { Poster } from "@/components/ui/poster";
import { Skeleton } from "@/components/ui/skeleton";
import { useDelayedFlag } from "@/hooks/use-delayed-flag";
import { previewText } from "@/lib/conversation";
import { usedWouldPlayVotes } from "@/lib/data";
import { nextMeeting } from "@/lib/meetings";
import type { RankingItem } from "@/lib/types";
import { formatRelative } from "@/lib/when";
import { cn } from "@/lib/utils";

/**
 * A section of the club page: a label, an optional link to its own page and a body with a reserved height,
 * so the page keeps its shape while each part loads (docs/product-direction.md §7).
 */
export function ClubCard({
  label,
  href,
  hrefLabel = "Ver tudo",
  id,
  className,
  children,
}: {
  label: string;
  href?: string;
  hrefLabel?: string;
  id?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-label={label} className={cn("card flex min-w-0 scroll-mt-24 flex-col overflow-hidden", className)}>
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
export function Lines({ loading, rows, children }: { loading: boolean; rows: number; children: React.ReactNode }) {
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

/** The next meeting with the member's answer (or the date poll), or an invitation to propose one. */
export function NextMeetingCard({
  base,
  meetings,
  onCreate,
  className,
}: {
  base: string;
  meetings: ReturnType<typeof useMeetings>;
  onCreate: () => void;
  className?: string;
}) {
  const { isAdmin } = useApp();
  const meeting = meetings.data ? nextMeeting(meetings.data) : null;
  return (
    <ClubCard label="Próximo encontro" href={`${base}/encontros`} hrefLabel="Encontros" className={cn("min-h-[11.5rem]", className)}>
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
                  <RsvpButtons size="sm" value={null} onChange={(status) => void meetings.answer(meeting, status)} />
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
              {meetings.status === "error" && !meetings.data ? "Não foi possível carregar" : "Nenhum encontro marcado"}
            </p>
            <p className="mt-1 text-subhead text-label-2">
              {isAdmin ? "Crie um e deixe o clube votar nas datas." : "Proponha um: os admins aprovam e o clube vota."}
            </p>
            <Button variant="tinted" size="sm" className="mt-3 self-start" onClick={onCreate}>
              <CalendarDays aria-hidden />
              {isAdmin ? "Novo encontro" : "Propor encontro"}
            </Button>
          </div>
        )}
      </Lines>
    </ClubCard>
  );
}

/** The last messages of the cycle's conversation and a field that opens it, ready to type. */
export function ConversationCard({
  base,
  thread,
  open,
  className,
}: {
  base: string;
  thread: ReturnType<typeof useThread>;
  /** Whether there is a cycle (and so a conversation) yet. */
  open: boolean;
  className?: string;
}) {
  const { profile } = useApp();
  const messages = (thread.state?.messages || []).filter((message) => !message.deleted_at).slice(-3);
  return (
    <ClubCard label="Conversa" href={`${base}/conversa`} hrefLabel="Abrir" className={cn("min-h-[15rem]", className)}>
      <Lines loading={open && !thread.state && thread.status === "loading"} rows={3}>
        {messages.length ? (
          <ul>
            {messages.map((message) => (
              // The row opens the conversation (its link stretches over the row); the face and the name sit
              // above that link and open the author's profile.
              <li
                key={message.id}
                className="relative flex min-h-14 items-start gap-3 px-4 py-2 transition-colors hover:bg-fill-4"
              >
                <PersonAvatar
                  person={message.author}
                  decorative
                  className="relative z-10 mt-0.5"
                  avatarClassName="size-9 text-[11px]"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <PersonLink
                      person={message.author}
                      className="relative z-10 truncate text-subhead font-medium text-label"
                    />
                    <span className="tabular shrink-0 text-caption text-label-2">{formatRelative(message.created_at)}</span>
                  </span>
                  <Link
                    href={`${base}/conversa`}
                    className="line-clamp-2 text-subhead text-label-2 [overflow-wrap:anywhere] after:absolute after:inset-0 after:content-['']"
                  >
                    {previewText(message.body, 160)}
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-1 items-center gap-3 px-4 pb-2">
            <MessageCircle aria-hidden className="size-8 shrink-0 text-label-3" strokeWidth={1.5} />
            <p className="text-subhead text-label-2">
              {!open
                ? "A conversa começa junto com o primeiro ciclo."
                : thread.status === "error" && !thread.state
                  ? "Não foi possível carregar a conversa."
                  : "Nenhuma mensagem ainda. Comece a conversa sobre o jogo do ciclo."}
            </p>
          </div>
        )}
      </Lines>
      {open && (
        <div className="mt-auto flex items-center gap-3 px-4 pb-4 pt-2">
          {profile ? (
            <PersonAvatar person={profile} avatarClassName="size-9 text-[11px]" />
          ) : (
            <Avatar className="size-9 text-[11px]" />
          )}
          <Link
            href={`${base}/conversa?escrever=1`}
            className="flex min-h-11 min-w-0 flex-1 items-center rounded-field bg-fill-3 px-4 text-body text-label-3 transition-colors hover:bg-fill-2"
          >
            Escrever…
          </Link>
        </div>
      )}
    </ClubCard>
  );
}

/** The vote on the next game: the member's votes left, the top three and the way to the voting page. */
export function VotingCard({
  base,
  ranking,
  rankingStatus,
  month,
  className,
}: {
  base: string;
  ranking: RankingItem[] | undefined;
  rankingStatus: string;
  month: string | null;
  className?: string;
}) {
  const { voteLimit } = useApp();
  const loading = Boolean(month) && ranking === undefined && rankingStatus === "loading";
  const skeleton = useDelayedFlag(loading);
  const top = (ranking || []).filter((item) => item.totalPoints > 0 || item.votesCount > 0).slice(0, 3);
  const used = ranking ? usedWouldPlayVotes(ranking) : 0;
  return (
    <ClubCard label="Votação do próximo jogo" href={`${base}/ranking`} hrefLabel="Ver tudo" className={cn("min-h-[17rem]", className)}>
      <div className="flex items-center gap-4 px-4 pb-3">
        {loading ? (
          // The sentence depends on the ranking: until it arrives the space is kept (a skeleton after 300 ms).
          <div aria-hidden className={cn("min-w-0 flex-1", !skeleton && "invisible")}>
            <div className="text-headline">
              <Skeleton className="inline-block h-[0.8lh] w-44 max-w-full align-middle" />
            </div>
            <div className="mt-1 flex h-3 gap-1.5">
              <Skeleton className="h-3 w-16" />
            </div>
          </div>
        ) : (
          <div className="min-w-0 flex-1">
            <p className="truncate text-headline text-label">
              {!month
                ? "Abre com o primeiro ciclo"
                : voteLimit === null || !ranking
                  ? "Vote no próximo jogo"
                  : `${Math.max(0, voteLimit - used)} de ${voteLimit} ${voteLimit === 1 ? "voto disponível" : "votos disponíveis"}`}
            </p>
            {voteLimit !== null && voteLimit <= 10 && ranking && (
              <div role="img" aria-label={`${used} de ${voteLimit} votos usados`} className="mt-1.5 flex h-3 gap-1.5">
                {Array.from({ length: voteLimit }).map((_, index) => (
                  <span
                    key={index}
                    className={cn(
                      "size-3 rounded-full",
                      index < used ? "bg-accent" : "shadow-[inset_0_0_0_1.5px_var(--label-3)]",
                    )}
                  />
                ))}
              </div>
            )}
          </div>
        )}
        {month && (
          <ButtonLink href={`${base}/ranking`} size="sm" className="shrink-0 px-5">
            Votar
          </ButtonLink>
        )}
      </div>
      <Lines loading={loading} rows={3}>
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
              {rankingStatus === "error" && !ranking
                ? "Não foi possível carregar a votação."
                : "Nenhum jogo votado ainda. Sugira jogos pelo Explorar e vote na votação do clube."}
            </p>
          </div>
        )}
      </Lines>
    </ClubCard>
  );
}
