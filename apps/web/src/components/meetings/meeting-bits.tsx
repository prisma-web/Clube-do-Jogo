"use client";

import { Check, ChevronsUpDown, CircleHelp, Clock3, MapPin, Video, X } from "lucide-react";
import { MEETING_CHANGED_LABEL, MEETING_DATE_UNKNOWN_LABEL, MEETING_MODE_LABELS, MEETING_STATUS_LABELS, RSVP_LABELS, RSVP_ORDER, isMeetingChanged } from "@clube-do-jogo/domain/meetings";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import type { ClubMeeting, MeetingStatus, RsvpStatus } from "@/lib/meetings";
import { calendarTile, formatWeekdayTime } from "@/lib/when";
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
  return isMeetingChanged(meeting) ? <Pill tone="orange">{MEETING_CHANGED_LABEL}</Pill> : null;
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
          <span className="text-[0.625rem] font-semibold leading-3 text-accent-text">{tile.month}</span>
          <span className="tabular text-[1.0625rem] font-semibold leading-5 text-label">{tile.day}</span>
        </>
      ) : (
        <span className="text-title3 leading-6 text-label-3">?</span>
      )}
    </span>
  );
}

export function MeetingFacts({ meeting }: { meeting: Pick<ClubMeeting, "starts_at" | "location_name" | "mode" | "status"> }) {
  const when = meeting.starts_at ? formatWeekdayTime(meeting.starts_at) : MEETING_DATE_UNKNOWN_LABEL;
  const Place = meeting.location_name ? MapPin : Video;
  const place = meeting.location_name || (meeting.mode === "online" ? MEETING_MODE_LABELS.online : null);
  return (
    <span className="mt-1 flex min-w-0 flex-wrap gap-x-4 gap-y-0.5 text-subhead text-label-2 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-label-3">
      <span className="tabular inline-flex items-center gap-1.5 whitespace-nowrap">
        <Clock3 aria-hidden />
        {when}
      </span>
      {place && (
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <Place aria-hidden />
          <span className="truncate">{place}</span>
        </span>
      )}
    </span>
  );
}


export function RsvpMenu({ value, onChange, compact = false }: { value: RsvpStatus; onChange: (status: RsvpStatus) => void; compact?: boolean }) {
  const Icon = RSVP_ICON[value];
  return (
    <Menu>
      <MenuTrigger asChild>
        {compact ? (
          <button
            type="button"
            aria-label={`Sua resposta: ${RSVP_LABELS[value]}. Alterar`}
            style={{ "--tone": TONES[RSVP_TONE[value]], color: TONE_INK } as React.CSSProperties}
            className="hit inline-flex h-8 shrink-0 items-center gap-1.5 rounded-button bg-[color-mix(in_srgb,var(--tone)_18%,transparent)] px-3 text-footnote font-semibold transition-colors duration-150 hover:bg-[color-mix(in_srgb,var(--tone)_28%,transparent)] [&_svg]:size-3.5"
          >
            <Icon aria-hidden strokeWidth={2.6} />
            {RSVP_LABELS[value]}
          </button>
        ) : (
          <button
            type="button"
            aria-label={`Sua resposta: ${RSVP_LABELS[value]}. Alterar`}
            style={{ "--tone": TONES[RSVP_TONE[value]] } as React.CSSProperties}
            className="flex h-12 w-full min-w-0 items-center gap-2.5 rounded-button bg-[color-mix(in_srgb,var(--tone)_15%,transparent)] pl-2 pr-4 text-left transition-[background-color,transform] duration-150 hover:bg-[color-mix(in_srgb,var(--tone)_22%,transparent)] press:scale-[0.98]"
          >
            <span
              style={{ color: TONE_INK }}
              className="grid size-8 shrink-0 place-items-center rounded-button bg-[color-mix(in_srgb,var(--tone)_22%,transparent)]"
            >
              <Icon aria-hidden className="size-[1.1rem]" strokeWidth={2.6} />
            </span>
            <span style={{ color: TONE_INK }} className="min-w-0 flex-1 truncate text-headline">
              {RSVP_LABELS[value]}
            </span>
            <span className="text-subhead text-label-2">Alterar</span>
            <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-label-2" />
          </button>
        )}
      </MenuTrigger>
      <MenuContent className="min-w-48">
        {RSVP_ORDER.map((status) => {
          const OptionIcon = RSVP_ICON[status];
          return (
            <MenuItem
              key={status}
              role="menuitemradio"
              aria-checked={status === value}
              className={status === value ? "font-semibold" : undefined}
              icon={
                <span style={{ "--tone": TONES[RSVP_TONE[status]], color: TONE_INK } as React.CSSProperties}>
                  <OptionIcon strokeWidth={2.4} />
                </span>
              }
              onSelect={() => status !== value && onChange(status)}
            >
              {RSVP_LABELS[status]}
            </MenuItem>
          );
        })}
      </MenuContent>
    </Menu>
  );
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
      {RSVP_ORDER.map((status) => {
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
              counts ? "h-16 flex-1 flex-col rounded-control px-1 text-subhead" : "min-w-fit flex-1 gap-1.5 rounded-full px-1.5",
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
