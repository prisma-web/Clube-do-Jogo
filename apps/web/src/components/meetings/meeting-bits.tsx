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

/**
 * Ink for text over a tone tint: the label color with a share of the tone. Light themes take less of the
 * tone (system colors are too light to read on paper), dark themes more; both stay AA at caption size.
 */
const TONE_INK =
  "light-dark(color-mix(in srgb, var(--tone) 22%, var(--label)), color-mix(in srgb, var(--tone) 52%, var(--label)))";

/**
 * A small state label. The text is the label ink tinted with the tone (never the raw system color), so it
 * stays AA on cards in every theme; the state is always written out, the color only supports it.
 */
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

/** "Alterado": the date or place of a scheduled meeting changed after the decision. */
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

/** Calendar tile: short month over the day number. Without a date, a dashed tile ("a definir"). */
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

/**
 * "sáb, 30 de nov · 19:30 · Café Passeio", or what is still open. `short` drops the day and month (a row
 * that already shows the calendar tile): "sáb · 19:30 · Café Passeio".
 */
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

/**
 * The three answers side by side (44 pt or more each). The chosen one is filled with its tone and carries
 * `aria-pressed`; the label is always visible, so color is never the only signal.
 */
export function RsvpButtons({
  value,
  onChange,
  disabled,
  size = "md",
  className,
}: {
  value: RsvpStatus | null;
  onChange: (status: RsvpStatus) => void;
  disabled?: boolean;
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <div role="group" aria-label="Sua presença" className={cn("flex gap-2", className)}>
      {(["going", "maybe", "not_going"] as const).map((status) => {
        const selected = value === status;
        const Icon = RSVP_ICON[status];
        return (
          <button
            key={status}
            type="button"
            disabled={disabled}
            aria-pressed={selected}
            onClick={() => onChange(status)}
            style={
              { "--tone": TONES[RSVP_TONE[status]], ...(selected ? { color: TONE_INK } : null) } as React.CSSProperties
            }
            className={cn(
              "inline-flex min-w-0 flex-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2.5 font-medium transition-[background-color,color,transform] duration-150 press:scale-[0.96] disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4 [&_svg]:shrink-0",
              size === "sm" ? "h-11 text-subhead" : "h-12 text-body",
              selected
                ? "bg-[color-mix(in_srgb,var(--tone)_24%,transparent)] font-semibold shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--tone)_60%,transparent)]"
                : "bg-fill-3 text-label hover:bg-fill-2",
            )}
          >
            <Icon aria-hidden strokeWidth={2.4} />
            {RSVP_LABELS[status]}
          </button>
        );
      })}
    </div>
  );
}
