"use client";

import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { clubMeetingsHref, clubTabLabels, nextMeetingCardLabels } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useAppPick } from "@/components/app-provider";
import { Lines } from "@/components/club/club-cards";
import { SectionAction } from "@/components/club/section-action";
import { useClub } from "@/components/club-provider";
import { ChangedPill, DateTile, MeetingFacts, RsvpButtons, RsvpMenu } from "@/components/meetings/meeting-bits";
import { MeetingCreate, planningTrailing } from "@/components/meetings/meetings-list";
import { useMeetings } from "@/components/meetings/use-meetings";
import { Button } from "@/components/ui/button";
import { SectionHeader } from "@/components/ui/page";
import { meetingsAhead, type ClubMeetingSummary } from "@/lib/meetings";

const SHOWN = 3;

function MeetingLine({ meeting, onAnswer }: { meeting: ClubMeetingSummary; onAnswer: ReturnType<typeof useMeetings>["answer"] }) {
  const { club } = useClub();
  const scheduled = meeting.status === "scheduled";
  return (
    <li>
      <div className="group relative flex items-center gap-3.5 py-2">
        <DateTile date={meeting.starts_at} className="size-[50px]" />
        <span className="min-w-0 flex-1">
          <Link
            href={`${clubMeetingsHref(club!.slug)}/${meeting.id}`}
            className="line-clamp-1 text-body font-semibold text-label [overflow-wrap:anywhere] after:absolute after:-inset-x-2 after:inset-y-0 after:rounded-control after:transition-colors group-hover:after:bg-fill-4"
          >
            {meeting.label}
          </Link>
          <MeetingFacts meeting={meeting} />
        </span>
        <span className="relative z-10 flex shrink-0 items-center gap-1.5">
          <ChangedPill meeting={meeting} />
          {!scheduled ? (
            <span className="pointer-events-none">{planningTrailing(meeting)}</span>
          ) : (
            meeting.my_rsvp && <RsvpMenu compact value={meeting.my_rsvp} onChange={(status) => void onAnswer(meeting, status)} />
          )}
        </span>
      </div>
      {scheduled && !meeting.my_rsvp && (
        <RsvpButtons size="sm" value={null} onChange={(status) => void onAnswer(meeting, status)} className="mb-2 mt-1 max-w-md [&_button]:h-9" />
      )}
    </li>
  );
}

export function MeetingsPeek({ onOpenAll }: { onOpenAll: () => void }) {
  const { clubId } = useClub();
  const { isAdmin } = useAppPick("isAdmin");
  const meetings = useMeetings();
  const [createOpen, setCreateOpen] = useState(false);
  const ahead = meetingsAhead(meetings.data ?? []).slice(0, SHOWN);
  return (
    <section aria-label={clubTabLabels.encontros} className="min-w-0">
      <SectionHeader title={clubTabLabels.encontros} action={<SectionAction onClick={onOpenAll}>{nextMeetingCardLabels.all}</SectionAction>} />
      <div className="mt-2">
        <Lines loading={meetings.data === undefined && !meetings.error} rows={2}>
          {ahead.length ? (
            <ul>
              {ahead.map((meeting) => (
                <MeetingLine key={meeting.id} meeting={meeting} onAnswer={meetings.answer} />
              ))}
            </ul>
          ) : (
            <div className="flex items-center gap-3.5 py-2">
              <span aria-hidden className="grid size-[50px] shrink-0 place-items-center rounded-control bg-fill-4 text-label-3">
                <CalendarDays className="size-5" />
              </span>
              <p className="min-w-0 flex-1 text-body text-label-2">
                {meetings.error && !meetings.data ? nextMeetingCardLabels.loadFailed : nextMeetingCardLabels.none}
              </p>
              <Button variant="gray" size="sm" onClick={() => setCreateOpen(true)} className="h-9 px-4">
                {isAdmin ? nextMeetingCardLabels.create : nextMeetingCardLabels.propose}
              </Button>
            </div>
          )}
        </Lines>
      </div>
      {clubId && <MeetingCreate meetings={meetings} open={createOpen} onOpenChange={setCreateOpen} />}
    </section>
  );
}
