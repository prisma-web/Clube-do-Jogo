"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

/**
 * Dates are local calendar days as `YYYY-MM-DD` (what `played_on` stores and `<input type="date">` used), and
 * date + time as `YYYY-MM-DDTHH:mm` (the old `datetime-local` value, read in the device's time zone).
 */
export type ISODate = string;

/** The week starts on Monday, like Paulo's Time Tracker calendar (S T Q Q S S D). */
const WEEK_STARTS_ON = 1;
const LOCALE = "pt-BR";

const pad = (part: number) => String(part).padStart(2, "0");
export const toISODate = (date: Date): ISODate => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
/** Noon, so adding days never trips over a daylight-saving change. */
export function fromISODate(value: string | null | undefined) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || "");
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  return Number.isNaN(date.getTime()) ? null : date;
}
const addDays = (value: ISODate, days: number) => {
  const date = fromISODate(value)!;
  date.setDate(date.getDate() + days);
  return toISODate(date);
};
/** Same day of another month, clamped to its last day (31 Jan + 1 month = 28/29 Feb). */
const addMonths = (value: ISODate, months: number) => {
  const date = fromISODate(value)!;
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  date.setDate(Math.min(day, new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()));
  return toISODate(date);
};
const monthStart = (value: ISODate) => `${value.slice(0, 7)}-01`;
const weekday = (value: ISODate) => (fromISODate(value)!.getDay() - WEEK_STARTS_ON + 7) % 7;
export const todayISODate = () => toISODate(new Date());
const clamp = (value: ISODate, min?: ISODate, max?: ISODate) =>
  min && value < min ? min : max && value > max ? max : value;

const shortFormat = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short", year: "numeric" });
const longFormat = new Intl.DateTimeFormat(LOCALE, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const monthFormat = new Intl.DateTimeFormat(LOCALE, { month: "long", year: "numeric" });
const weekdayNarrow = new Intl.DateTimeFormat(LOCALE, { weekday: "narrow" });
const weekdayLong = new Intl.DateTimeFormat(LOCALE, { weekday: "long" });
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "24 de nov. de 2026", the iOS compact date picker's format in pt-BR. */
export const formatPickerDate = (value: ISODate) => {
  const date = fromISODate(value);
  return date ? shortFormat.format(date) : "";
};

/** Hoje / Ontem / Amanhã, when they are inside the allowed range. */
function shortcuts(min?: ISODate, max?: ISODate) {
  const today = todayISODate();
  const days: Array<[string, ISODate]> = [["Hoje", today]];
  if (max && max <= today) days.push(["Ontem", addDays(today, -1)]);
  else if (min && min >= today) days.push(["Amanhã", addDays(today, 1)]);
  return days.filter(([, day]) => (!min || day >= min) && (!max || day <= max));
}

/**
 * Month grid (APG date picker dialog): ← → by day, ↑ ↓ by week, Home/End to the week's ends, PageUp/PageDown by
 * month (with Shift, by year), Enter/Space pick. Today is marked in the accent; the chosen day is filled with it.
 * Days outside `min`/`max` are shown but cannot be picked.
 */
export function Calendar({
  value,
  onPick,
  min,
  max,
}: {
  value: ISODate | null;
  onPick: (day: ISODate) => void;
  min?: ISODate;
  max?: ISODate;
}) {
  const today = todayISODate();
  const [focused, setFocused] = useState(() => clamp(value || today, min, max));
  const [month, setMonth] = useState(() => monthStart(focused));
  const grid = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const titleId = useId();

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${focused}"]`)?.focus();
  }, [focused]);

  const focusDay = (day: ISODate) => {
    const next = clamp(day, min, max);
    moved.current = true;
    setFocused(next);
    if (monthStart(next) !== month) setMonth(monthStart(next));
  };
  const changeMonth = (delta: number) => {
    const next = addMonths(month, delta);
    setMonth(next);
    setFocused(clamp(addMonths(focused, delta), min, max));
  };

  const first = addDays(month, -weekday(month));
  const days = Array.from({ length: 42 }, (_, index) => addDays(first, index));
  const weeks = Array.from({ length: 6 }, (_, row) => days.slice(row * 7, row * 7 + 7));
  const canBack = !min || addDays(month, -1) >= min;
  const nextMonth = addMonths(month, 1);
  const canForward = !max || nextMonth <= max;
  // The grid's single tab stop: the focused day when it is shown, else the month's first pickable day.
  const tabStop = monthStart(focused) === month ? focused : clamp(month, min, max);

  const onKeyDown = (event: React.KeyboardEvent) => {
    const keys: Record<string, () => ISODate> = {
      ArrowLeft: () => addDays(focused, -1),
      ArrowRight: () => addDays(focused, 1),
      ArrowUp: () => addDays(focused, -7),
      ArrowDown: () => addDays(focused, 7),
      Home: () => addDays(focused, -weekday(focused)),
      End: () => addDays(focused, 6 - weekday(focused)),
      PageUp: () => addMonths(focused, event.shiftKey ? -12 : -1),
      PageDown: () => addMonths(focused, event.shiftKey ? 12 : 1),
    };
    const move = keys[event.key];
    if (!move) return;
    event.preventDefault();
    focusDay(move());
  };

  const nav = "grid size-10 place-items-center rounded-full text-accent-text transition-colors hover:bg-fill-3 disabled:pointer-events-none disabled:text-label-4";
  return (
    <div className="w-[18.5rem] max-w-full select-none p-2">
      <div className="flex items-center justify-between gap-1 pb-1">
        <button type="button" className={nav} aria-label="Mês anterior" disabled={!canBack} onClick={() => changeMonth(-1)}>
          <ChevronLeft aria-hidden className="size-5" strokeWidth={2.4} />
        </button>
        <h2 id={titleId} aria-live="polite" className="text-headline text-label">
          {capitalize(monthFormat.format(fromISODate(month)!))}
        </h2>
        <button type="button" className={nav} aria-label="Próximo mês" disabled={!canForward} onClick={() => changeMonth(1)}>
          <ChevronRight aria-hidden className="size-5" strokeWidth={2.4} />
        </button>
      </div>
      <div ref={grid} role="grid" aria-labelledby={titleId} onKeyDown={onKeyDown}>
        <div role="row" className="grid grid-cols-7">
          {weeks[0].map((day) => (
            <span
              key={day}
              role="columnheader"
              aria-label={weekdayLong.format(fromISODate(day)!)}
              className="grid h-7 place-items-center text-caption font-semibold uppercase text-label-3 [@media(max-height:820px)]:h-6"
            >
              {weekdayNarrow.format(fromISODate(day)!)}
            </span>
          ))}
        </div>
        {weeks.map((week) => (
          <div key={week[0]} role="row" className="grid grid-cols-7">
            {week.map((day) => {
              const inMonth = day.slice(0, 7) === month.slice(0, 7);
              const selected = day === value;
              const isToday = day === today;
              const out = Boolean((min && day < min) || (max && day > max));
              return (
                <div key={day} role="gridcell" aria-selected={selected} className="grid place-items-center py-0.5 [@media(max-height:820px)]:py-0">
                  <button
                    type="button"
                    data-day={day}
                    tabIndex={day === tabStop ? 0 : -1}
                    aria-label={longFormat.format(fromISODate(day)!)}
                    aria-current={isToday ? "date" : undefined}
                    aria-disabled={out || undefined}
                    onClick={() => !out && onPick(day)}
                    onFocus={() => day !== focused && !out && setFocused(day)}
                    className={cn(
                      "tabular grid size-10 place-items-center rounded-full text-body outline-none transition-colors",
                      "focus-visible:shadow-[0_0_0_2px_var(--accent)]",
                      !inMonth && "text-label-3",
                      out ? "cursor-default text-label-4" : !selected && "hover:bg-fill-3",
                      isToday && !selected && !out && "font-semibold text-accent-text",
                      selected && "ui-button-filled bg-accent-solid font-semibold text-accent-fg",
                    )}
                  >
                    {Number(day.slice(8))}
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The calendar in an anchored popover, with the Hoje / Ontem shortcuts under it. */
function CalendarPopover({
  value,
  onChange,
  min,
  max,
  onClose,
}: {
  value: ISODate | null;
  onChange: (value: ISODate) => void;
  min?: ISODate;
  max?: ISODate;
  onClose: () => void;
}) {
  const pick = (day: ISODate) => {
    onChange(day);
    onClose();
  };
  const quick = shortcuts(min, max);
  return (
    <PopoverContent
      aria-label="Calendário"
      onOpenAutoFocus={(event) => {
        // Focus lands on the chosen day (or today), not on "Mês anterior".
        event.preventDefault();
        const root = event.currentTarget as HTMLElement;
        requestAnimationFrame(() => root.querySelector<HTMLButtonElement>('[role="grid"] button[tabindex="0"]')?.focus());
      }}
      className="max-w-[calc(100vw-1.5rem)]"
    >
      <Calendar value={value} onPick={pick} min={min} max={max} />
      {quick.length > 0 && (
        <div className="flex gap-2 px-3 pb-3">
          {quick.map(([label, day]) => (
            <button
              key={label}
              type="button"
              onClick={() => pick(day)}
              aria-pressed={day === value}
              className={cn(
                "hit h-8 rounded-button px-3.5 text-subhead font-medium transition-colors",
                day === value ? "bg-accent-soft text-accent-text" : "bg-fill-3 text-label hover:bg-fill-2",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </PopoverContent>
  );
}

/**
 * Campo de data: mostra "24 de nov. de 2026" e abre um calendário pt-BR ancorado (popover no celular e no desktop,
 * como o date picker compacto do iOS e o do Time Tracker). `variant="row"` é a pílula do lado direito de um
 * `ListRow`; `"field"` tem a altura e o fundo dos campos. Sempre há um valor (o calendário não tem "limpar").
 */
export function DatePicker({
  value,
  onChange,
  label,
  min,
  max,
  id,
  variant = "row",
  disabled,
  className,
}: {
  value: ISODate;
  onChange: (value: ISODate) => void;
  /** Nome do campo para leitores de tela ("Jogado em"). */
  label: string;
  min?: ISODate;
  max?: ISODate;
  id?: string;
  variant?: "row" | "field";
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const shown = formatPickerDate(value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          disabled={disabled}
          aria-label={`${label}: ${value ? longFormat.format(fromISODate(value)!) : "escolher data"}`}
          className={cn(
            "tabular inline-flex items-center gap-2 rounded-field bg-fill-3 text-body text-label outline-none transition-[background-color,box-shadow] hover:bg-fill-2 focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] disabled:opacity-50 aria-expanded:bg-fill-2",
            variant === "row" ? "h-9 px-3" : "h-11 w-full px-4 text-left",
            className,
          )}
        >
          {variant === "field" && <CalendarDays aria-hidden className="size-[1.1em] shrink-0 text-label-2" />}
          <span className={cn("min-w-0 flex-1 truncate", !shown && "text-label-3")}>{shown || "Escolher data"}</span>
        </button>
      </PopoverTrigger>
      <CalendarPopover value={value || null} onChange={onChange} min={min} max={max} onClose={() => setOpen(false)} />
    </Popover>
  );
}

/** "1930", "19:30", "19h30", "19h", "7" → minutes since midnight; null when it is not a time. */
export function parseTime(text: string) {
  const clean = text.trim().toLowerCase().replace(/\s+/g, "");
  if (!clean) return null;
  let hours: number;
  let minutes: number;
  const separated = /^(\d{1,2})(?:[:h.](\d{1,2})?)?(?:min)?$/.exec(clean);
  const digits = /^\d{3,4}$/.test(clean);
  if (digits) {
    hours = Number(clean.slice(0, -2));
    minutes = Number(clean.slice(-2));
  } else if (separated) {
    hours = Number(separated[1]);
    minutes = Number(separated[2] || 0);
  } else return null;
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}
const formatTime = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

/**
 * Data e hora (encontros): o `DatePicker` e uma hora digitável ("1930", "19:30", "19h" viram 19:30), como os
 * campos de hora do Time Tracker. `value`/`onChange` usam `YYYY-MM-DDTHH:mm` (o antigo `datetime-local`); só sai
 * um valor quando data e hora estão completas. `min` e `required` valem na validação do
 * formulário, com a mensagem no campo de hora.
 */
export function DateTimeField({
  label,
  value,
  onChange,
  hint,
  required,
  min,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: React.ReactNode;
  required?: boolean;
  /** Primeiro instante aceito, `YYYY-MM-DDTHH:mm`. */
  min?: string;
}) {
  const baseId = useId();
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState(value.slice(0, 10));
  const [time, setTime] = useState(value.slice(11, 16));
  const timeRef = useRef<HTMLInputElement>(null);
  const minutes = parseTime(time);
  const composed = day && minutes !== null ? `${day}T${formatTime(minutes)}` : "";
  // A new value from outside (a reset after saving, another meeting) replaces what was being typed.
  const [outside, setOutside] = useState(value);
  if (value !== outside) {
    setOutside(value);
    if (value !== composed) {
      setDay(value.slice(0, 10));
      setTime(value.slice(11, 16));
    }
  }

  const emit = (nextDay: string, nextTime: string) => {
    const parsed = parseTime(nextTime);
    const next = nextDay && parsed !== null ? `${nextDay}T${formatTime(parsed)}` : "";
    if (next !== value) {
      setOutside(next);
      onChange(next);
    }
  };

  const minDay = min?.slice(0, 10);
  useLayoutEffect(() => {
    const input = timeRef.current;
    if (!input) return;
    let message = "";
    if (time && minutes === null) message = "Use o formato 19:30.";
    else if (day && !time) message = "Informe a hora.";
    else if (!day && time) message = "Escolha a data.";
    else if (!day && !time && required) message = "Escolha a data e a hora.";
    else if (composed && min && composed < min) message = "Escolha um horário no futuro.";
    input.setCustomValidity(message);
  }, [composed, day, min, minutes, required, time]);

  const hintId = hint ? `${baseId}-hint` : undefined;
  const control = "h-11 rounded-field bg-fill-3 text-body text-label outline-none transition-[background-color,box-shadow] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)]";
  return (
    <div className="min-w-0">
      <p id={`${baseId}-label`} className="mb-1.5 block px-4 text-footnote font-medium text-label-2">
        {label}
      </p>
      <div role="group" aria-labelledby={`${baseId}-label`} aria-describedby={hintId} className="flex gap-2">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={`Data: ${day ? longFormat.format(fromISODate(day)!) : "escolher"}`}
              className={cn(control, "tabular inline-flex min-w-0 flex-1 items-center gap-2 px-4 text-left hover:bg-fill-2 aria-expanded:bg-fill-2")}
            >
              <CalendarDays aria-hidden className="size-[1.1em] shrink-0 text-label-2" />
              <span className={cn("min-w-0 flex-1 truncate", !day && "text-label-3")}>{day ? formatPickerDate(day) : "Escolher data"}</span>
            </button>
          </PopoverTrigger>
          <CalendarPopover
            value={day || null}
            min={minDay}
            onChange={(next) => {
              setDay(next);
              emit(next, time);
              if (!time) requestAnimationFrame(() => timeRef.current?.focus());
            }}
            onClose={() => setOpen(false)}
          />
        </Popover>
        <input
          ref={timeRef}
          aria-label="Hora"
          inputMode="numeric"
          autoComplete="off"
          placeholder="--:--"
          maxLength={6}
          value={time}
          onChange={(event) => {
            setTime(event.target.value);
            emit(day, event.target.value);
          }}
          onFocus={(event) => event.currentTarget.select()}
          onBlur={() => minutes !== null && setTime(formatTime(minutes))}
          className={cn(control, "tabular w-[5.5rem] shrink-0 px-3 text-center placeholder:text-label-3 invalid:[&:not(:focus):not(:placeholder-shown)]:shadow-[0_0_0_1.5px_var(--red)]")}
        />
      </div>
      {hint && (
        <p id={hintId} className="mt-1.5 px-4 text-footnote text-label-3">
          {hint}
        </p>
      )}
    </div>
  );
}
