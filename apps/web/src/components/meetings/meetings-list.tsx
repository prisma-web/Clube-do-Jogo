"use client";

import { CalendarDays, ChevronRight, Plus } from "lucide-react";
import Link from "@/components/app-link";
import { useAppPick } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { ChangedPill, DateTile, MeetingFacts, MeetingStatusPill, Pill, RsvpPill } from "@/components/meetings/meeting-bits";
import { MeetingCreateSheet } from "@/components/meetings/meeting-sheets";
import type { useMeetings } from "@/components/meetings/use-meetings";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ListSection } from "@/components/ui/list";
import { QueryState } from "@/components/ui/query-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useNav } from "@/hooks/use-nav-target";
import { splitMeetings, type ClubMeetingSummary } from "@/lib/meetings";
import { createDataPort } from "@/lib/supabase/client";
import { clubMeetingsHref } from "@clube-do-jogo/domain";
import { meetingCreatedMessage, meetingPlanningCue, meetingSuggestionCount } from "@clube-do-jogo/domain/meetings";

type Meetings = ReturnType<typeof useMeetings>;

function MeetingsSkeleton() {
  return (
    <div className="space-y-6" aria-label="Carregando encontros">
      {[2, 1].map((rows, section) => (
        <div key={section}>
          <Skeleton className="mb-2 ml-4 h-4 w-28" />
          <div className="card divide-y divide-separator overflow-hidden">
            {Array.from({ length: rows }).map((_, index) => (
              <div key={index} className="flex h-16 items-center gap-3 px-4">
                <Skeleton className="size-12" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-3 w-2/3" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function planningTrailing(meeting: ClubMeetingSummary) {
  const cue = meetingPlanningCue(meeting);
  if (cue.kind === "proposed") return <MeetingStatusPill status="proposed" />;
  if (cue.kind === "suggest") return <Pill tone="accent">Sugerir</Pill>;
  if (cue.kind === "vote") return <Pill tone="accent">Votar</Pill>;
  return <span className="text-subhead text-label-2">{meetingSuggestionCount(cue.count)}</span>;
}

export function MeetingCreateButton({ onClick, className }: { onClick: () => void; className?: string }) {
  const { isAdmin } = useAppPick("isAdmin");
  return (
    <Button variant="tinted" size="sm" onClick={onClick} className={className}>
      <Plus aria-hidden />
      {isAdmin ? "Novo" : "Propor"}
    </Button>
  );
}

export function MeetingCreate({ meetings, open, onOpenChange }: { meetings: Meetings; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { club, clubId } = useClub();
  const { isAdmin, activeCycle } = useAppPick("isAdmin", "activeCycle");
  const nav = useNav();
  const toast = useToast();
  return (
    <MeetingCreateSheet
      open={open}
      onOpenChange={onOpenChange}
      supabase={createDataPort(clubId).database}
      clubId={clubId!}
      manager={isAdmin}
      cycle={activeCycle}
      onCreated={(meeting) => {
        void meetings.refetch();
        toast.show({ message: meetingCreatedMessage(meeting.status) });
        nav.push(`${clubMeetingsHref(club!.slug)}/${meeting.id}`);
      }}
    />
  );
}

export function MeetingsList({ meetings, onCreate, wide = false }: { meetings: Meetings; onCreate: () => void; wide?: boolean }) {
  const { club } = useClub();
  const { isAdmin } = useAppPick("isAdmin");
  const row = (meeting: ClubMeetingSummary, trailing: React.ReactNode) => (
    <li key={meeting.id}>
      <Link
        href={`${clubMeetingsHref(club!.slug)}/${meeting.id}`}
        className="flex min-h-16 items-center gap-3 py-2 pl-4 pr-3 transition-colors duration-100 hover:bg-fill-4 active:bg-fill-3"
      >
        <DateTile date={meeting.starts_at} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-body text-label [overflow-wrap:anywhere]">{meeting.label}</span>
          <MeetingFacts meeting={meeting} />
          <span className="mt-1.5 flex flex-wrap items-center gap-1.5 min-[440px]:hidden">{trailing}</span>
        </span>
        <span className="hidden shrink-0 flex-col items-end gap-1 min-[440px]:flex">{trailing}</span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-label-4" />
      </Link>
    </li>
  );
  return (
    <QueryState
      query={meetings}
      isEmpty={(items) => items.length === 0}
      skeleton={<MeetingsSkeleton />}
      errorTitle="Não foi possível carregar os encontros"
      empty={
        <EmptyState
          icon={<CalendarDays />}
          title="Nenhum encontro ainda"
          message={isAdmin ? undefined : "Um administrador aprova a proposta e o clube vota nas datas."}
          action={
            <Button onClick={onCreate}>{isAdmin ? "Novo encontro" : "Propor encontro"}</Button>
          }
        />
      }
    >
      {(items) => {
        const { upcoming, planning, past } = splitMeetings(items);
        return (
          <div className={wide ? "club-meetings" : "space-y-6"}>
            <div className="min-w-0 space-y-6">
            {upcoming.length > 0 && (
              <ListSection title="Próximos">
                {upcoming.map((meeting) =>
                  row(
                    meeting,
                    <>
                      <ChangedPill meeting={meeting} />
                      {meeting.my_rsvp ? (
                        <RsvpPill status={meeting.my_rsvp} />
                      ) : (
                        <Pill tone="accent">Responder</Pill>
                      )}
                    </>,
                  ),
                )}
              </ListSection>
            )}
            {planning.length > 0 && (
              <ListSection title="Em planejamento" footer="Sugira datas e lugares e marque as que você pode.">
                {planning.map((meeting) => row(meeting, planningTrailing(meeting)))}
              </ListSection>
            )}
            {!upcoming.length && !planning.length && (
              <div className="card px-4 py-5">
                <p className="text-headline text-label">Nenhum encontro em aberto</p>
                <p className="mt-1 text-subhead text-label-2">
                  {isAdmin ? "Crie o próximo quando quiser." : "Que tal propor o próximo?"}
                </p>
              </div>
            )}
            </div>
            {past.length > 0 && (
              <ListSection title="Anteriores">
                {past.map((meeting) => row(meeting, <MeetingStatusPill status={meeting.status} />))}
              </ListSection>
            )}
          </div>
        );
      }}
    </QueryState>
  );
}
