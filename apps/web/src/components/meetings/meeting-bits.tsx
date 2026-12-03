"use client";

import { Check, CircleHelp, X } from "lucide-react";
import { MEETING_STATUS_LABELS, RSVP_LABELS, isMeetingChanged } from "@clube-do-jogo/domain/meetings";
import type { ClubMeeting, MeetingStatus, RsvpStatus } from "@/lib/meetings";
import { calendarTile, formatEventDate, formatWeekdayTime } from "@/lib/when";
import { cn } from "@/lib/utils";

const TONES = {
  accent: "var(--accent)",
  green: "var(--green)",
  orange: "var(--orange)",
  red: "var(--red)",
  neutral: "var(--gray)",
} as const;

const TONE_INK =
  "light-dark(color-mix(in srgb, var(--tone) 22%, var(--label)), color-mix(in srgb, var(--tone) 52%, var(--label)))";

export function Pill({
  tone = "neutral",
  className,
  children,
}: {
  tone?: keyof typeof TONES;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      style={{ "--tone": TONES[tone], color: TONE_INK } as React.CSSProperties}
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-caption font-semibold [&_svg]:size-3.5",
        "bg-[color-mix(in_srgb,var(--tone)_18%,transparent)]",
        className,
      )}
    >
      {children}
    </span>
  );
}

const STATUS_TONE: Record<MeetingStatus, keyof typeof TONES> = {
  proposed: "orange",
  planning: "accent",
  scheduled: "green",
  cancelled: "red",
  done: "neutral",
};

export function MeetingStatusPill({ status }: { status: MeetingStatus }) {
  return <Pill tone={STATUS_TONE[status]}>{MEETING_STATUS_LABELS[status]}</Pill>;
}

export function ChangedPill({ meeting }: { meeting: Pick<ClubMeeting, "status" | "changed_at"> }) {
  return isMeetingChanged(meeting) ? <Pill tone="orange">Alterado</Pill> : null;
}

const RSVP_TONE: Record<RsvpStatus, keyof typeof TONES> = { going: "green", maybe: "orange", not_going: "red" };
const RSVP_ICON = { going: Check, maybe: CircleHelp, not_going: X } as const;

export function RsvpPill({ status }: { status: RsvpStatus }) {
  const Icon = RSVP_ICON[status];
  return (
    <Pill tone={RSVP_TONE[status]}>
      <Icon aria-hidden strokeWidth={2.6} />
      {RSVP_LABELS[status]}
    </Pill>
  );
}

export function DateTile({ date, className }: { date: string | null; className?: string }) {
  const tile = date ? calendarTile(date) : null;
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-12 shrink-0 place-content-center rounded-control text-center",
        tile ? "bg-fill-3" : "shadow-[inset_0_0_0_1.5px_var(--separator)]",
        className,
      )}
    >
      {tile ? (
        <>
          <span className="text-caption2 font-semibold leading-3 text-accent-text">{tile.month}</span>
          <span className="tabular text-title3 font-semibold leading-6 text-label">{tile.day}</span>
        </>
      ) : (
        <span className="text-title3 leading-6 text-label-3">?</span>
      )}
    </span>
  );
}

export function meetingSummaryLine(
  meeting: Pick<ClubMeeting, "starts_at" | "location_name" | "mode" | "status">,
  short = false,
) {
  const parts: string[] = [];
  if (meeting.starts_at) parts.push(short ? formatWeekdayTime(meeting.starts_at) : formatEventDate(meeting.starts_at));
  else if (meeting.status === "planning" || meeting.status === "proposed") parts.push("Data a definir");
  if (meeting.location_name) parts.push(meeting.location_name);
  else if (meeting.mode === "online") parts.push("Online");
  return parts.join(" · ");
}

export function RsvpButtons({
  value,
  counts,
  onChange,
  disabled,
  size = "md",
  className,
}: {
  value: RsvpStatus | null;
  counts?: Record<RsvpStatus, number>;
  onChange: (status: RsvpStatus) => void;
  disabled?: boolean;
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <div role="group" aria-label="Sua presença" className={cn("flex gap-2", className)}>
      {(["not_going", "maybe", "going"] as const).map((status) => {
        const selected = value === status;
        const Icon = RSVP_ICON[status];
        return (
          <button
            key={status}
            type="button"
            disabled={disabled}
            aria-pressed={selected}
            aria-label={counts && `${RSVP_LABELS[status]}: ${counts[status]} ${counts[status] === 1 ? "pessoa" : "pessoas"}`}
            onClick={() => onChange(status)}
            style={
              { "--tone": TONES[RSVP_TONE[status]], ...(selected ? { color: TONE_INK } : null) } as React.CSSProperties
            }
            className={cn(
              "inline-flex min-w-0 items-center justify-center whitespace-nowrap font-medium transition-[background-color,color,transform] duration-150 press:scale-[0.96] disabled:pointer-events-none disabled:opacity-70 [&_svg]:size-4 [&_svg]:shrink-0",
              counts ? "h-16 flex-1 flex-col rounded-control px-1 text-subhead" : "flex-auto gap-1.5 rounded-full px-2.5",
              !counts && (size === "sm" ? "h-11 text-subhead" : "h-12 text-body"),
              selected
                ? "bg-[color-mix(in_srgb,var(--tone)_24%,transparent)] font-semibold shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--tone)_60%,transparent)]"
                : "bg-fill-3 text-label hover:bg-fill-2",
            )}
          >
            {counts ? (
              <>
                <span className="tabular text-title3 font-semibold leading-6">{counts[status]}</span>
                <span className="inline-flex items-center gap-1">
                  <Icon aria-hidden strokeWidth={2.4} />
                  {RSVP_LABELS[status]}
                </span>
              </>
            ) : (
              <>
                <Icon aria-hidden strokeWidth={2.4} />
                {RSVP_LABELS[status]}
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
