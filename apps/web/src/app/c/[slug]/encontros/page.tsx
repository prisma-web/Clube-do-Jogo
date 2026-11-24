"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronRight, Plus } from "lucide-react";
import Link from "@/components/app-link";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import {
  DateTile,
  MeetingStatusPill,
  ChangedPill,
  Pill,
  RsvpPill,
  meetingSummaryLine,
} from "@/components/meetings/meeting-bits";
import { MeetingCreateSheet } from "@/components/meetings/meeting-sheets";
import { useMeetings } from "@/components/meetings/use-meetings";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ListSection } from "@/components/ui/list";
import { Page, PageHeader } from "@/components/ui/page";
import { QueryState } from "@/components/ui/query-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { splitMeetings, type ClubMeetingSummary } from "@/lib/meetings";
import { createClient } from "@/lib/supabase/client";

/** Same row geometry as the list, so it arrives without a jump. */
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

function planningTrailing(meeting: ClubMeetingSummary) {
  if (meeting.status === "proposed") return <MeetingStatusPill status="proposed" />;
  if (!meeting.option_count) return <Pill tone="accent">Sugerir</Pill>;
  if (!meeting.my_vote_count) return <Pill tone="accent">Votar</Pill>;
  return (
    <span className="text-subhead text-label-2">
      {meeting.option_count} {meeting.option_count === 1 ? "sugestão" : "sugestões"}
    </span>
  );
}

export default function MeetingsPage() {
  const { club, clubId } = useClub();
  const { isAdmin, activeCycle } = useApp();
  const router = useRouter();
  const toast = useToast();
  const meetings = useMeetings();
  const [createOpen, setCreateOpen] = useState(false);
  const base = `/c/${club!.slug}`;

  const row = (meeting: ClubMeetingSummary, trailing: React.ReactNode) => (
    <li key={meeting.id}>
      <Link
        href={`${base}/encontros/${meeting.id}`}
        className="flex min-h-16 items-center gap-3 py-2 pl-4 pr-3 transition-colors duration-100 hover:bg-fill-4 active:bg-fill-3"
      >
        <DateTile date={meeting.starts_at} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-body text-label [overflow-wrap:anywhere]">{meeting.label}</span>
          <span className="mt-0.5 block truncate text-subhead text-label-2">{meetingSummaryLine(meeting, true)}</span>
          {/* Phones: the pills go under the text, which then gets the row's whole width. */}
          <span className="mt-1.5 flex flex-wrap items-center gap-1.5 min-[440px]:hidden">{trailing}</span>
        </span>
        <span className="hidden shrink-0 flex-col items-end gap-1 min-[440px]:flex">{trailing}</span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-label-4" />
      </Link>
    </li>
  );
  const create = (
    <Button variant="tinted" size="sm" onClick={() => setCreateOpen(true)}>
      <Plus aria-hidden />
      {isAdmin ? "Novo" : "Propor"}
    </Button>
  );

  return (
    <Page>
      <PageHeader title="Encontros" back={base} backLabel={club!.name} trailing={create} />
      <div className="min-h-[50svh]">
        <QueryState
          query={meetings}
          skeleton={<MeetingsSkeleton />}
          errorTitle="Não foi possível carregar os encontros"
          empty={
            <EmptyState
              icon={<CalendarDays />}
              title="Nenhum encontro ainda"
              message={isAdmin ? undefined : "Um administrador aprova a proposta e o clube vota nas datas."}
              action={
                <Button onClick={() => setCreateOpen(true)}>{isAdmin ? "Novo encontro" : "Propor encontro"}</Button>
              }
            />
          }
        >
          {(items) => {
            const { upcoming, planning, past } = splitMeetings(items);
            return (
              <div className="space-y-6">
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
                {past.length > 0 && (
                  <ListSection title="Anteriores">
                    {past.map((meeting) => row(meeting, <MeetingStatusPill status={meeting.status} />))}
                  </ListSection>
                )}
              </div>
            );
          }}
        </QueryState>
      </div>
      <MeetingCreateSheet
        open={createOpen}
        onOpenChange={setCreateOpen}
        supabase={createClient(clubId)}
        clubId={clubId!}
        manager={isAdmin}
        gameTitle={activeCycle?.game?.title}
        onCreated={(meeting) => {
          void meetings.refresh();
          toast.show({
            message:
              meeting.status === "proposed"
                ? "Proposta enviada aos administradores"
                : meeting.status === "scheduled"
                  ? "Encontro marcado"
                  : "Encontro criado",
          });
          router.push(`${base}/encontros/${meeting.id}`);
        }}
      />
    </Page>
  );
}
