"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { chooseDate, dateChoice, dateChoiceLabels, formatMonth, formatPartialDate, type DateChoice, type PartialDate } from "@clube-do-jogo/domain";
import { Chip } from "@/components/ui/chip";
import { Calendar } from "@/components/ui/date-picker";
import { Disclosure } from "@/components/ui/disclosure";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const FIRST_YEAR = 1970;
const cell =
  "tabular grid h-11 place-items-center rounded-button text-body outline-none transition-colors focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] disabled:text-label-4";
const cellTone = (selected: boolean) => (selected ? "ui-button-filled font-semibold" : "text-label enabled:hover:bg-fill-3");

type PickerProps = { value: PartialDate; today: string; onPick: (date: string) => void };

function MonthPicker({ value, today, onPick }: PickerProps) {
  const [year, setYear] = useState(Number(value.date.slice(0, 4)));
  const step = (delta: number, label: string, disabled: boolean, Icon: typeof ChevronLeft) => (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={() => setYear(year + delta)}
      className="grid size-11 place-items-center rounded-full text-accent-text transition-colors hover:bg-fill-3 disabled:text-label-4"
    >
      <Icon aria-hidden className="size-5" strokeWidth={2.4} />
    </button>
  );
  return (
    <div className="w-[18.5rem] max-w-full p-2">
      <div className="flex items-center justify-between">
        {step(-1, "Ano anterior", year <= FIRST_YEAR, ChevronLeft)}
        <span aria-live="polite" className="tabular text-headline text-label">
          {year}
        </span>
        {step(1, "Próximo ano", year >= Number(today.slice(0, 4)), ChevronRight)}
      </div>
      <div className="grid grid-cols-3 gap-1">
        {Array.from({ length: 12 }, (_, index) => {
          const month = `${year}-${String(index + 1).padStart(2, "0")}`;
          const selected = month === value.date.slice(0, 7);
          return (
            <button
              key={month}
              type="button"
              aria-label={formatMonth(month, { capitalize: false })}
              aria-pressed={selected}
              disabled={month > today.slice(0, 7)}
              onClick={() => onPick(`${month}-01`)}
              className={cn(cell, cellTone(selected))}
            >
              {formatMonth(month, { includeYear: false }).slice(0, 3)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function YearPicker({ value, today, onPick }: PickerProps) {
  const last = Number(today.slice(0, 4));
  const chosen = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const box = chosen.current?.parentElement;
    if (box) box.scrollTop = chosen.current!.offsetTop - box.clientHeight / 2;
  }, []);
  return (
    <div className="relative grid max-h-64 w-[18.5rem] max-w-full grid-cols-4 gap-1 overflow-y-auto overscroll-contain p-2">
      {Array.from({ length: last - FIRST_YEAR + 1 }, (_, index) => {
        const year = String(last - index);
        const selected = year === value.date.slice(0, 4);
        return (
          <button
            key={year}
            ref={selected ? chosen : undefined}
            type="button"
            aria-pressed={selected}
            onClick={() => onPick(`${year}-01-01`)}
            className={cn(cell, cellTone(selected))}
          >
            {year}
          </button>
        );
      })}
    </div>
  );
}

function PickedChip({
  choice,
  selected,
  value,
  today,
  onChange,
}: {
  choice: "day" | "month" | "year";
  selected: boolean;
  value: PartialDate | null;
  today: string;
  onChange: (value: PartialDate) => void;
}) {
  const [open, setOpen] = useState(false);
  const draft = chooseDate(choice, value, today)!;
  const pick = (date: string) => {
    onChange({ date, precision: choice });
    setOpen(false);
  };
  const props = { value: draft, today, onPick: pick };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next && choice !== "day") onChange(draft);
      }}
    >
      <PopoverTrigger asChild>
        <Chip selected={selected}>{dateChoiceLabels[choice]}</Chip>
      </PopoverTrigger>
      <PopoverContent aria-label={dateChoiceLabels[choice]} className="max-w-[calc(100vw-1.5rem)]">
        {choice === "day" ? (
          <Calendar value={draft.date} max={today} onPick={pick} />
        ) : choice === "month" ? (
          <MonthPicker {...props} />
        ) : (
          <YearPicker {...props} />
        )}
      </PopoverContent>
    </Popover>
  );
}

export function WhenField({
  label,
  value,
  today,
  onChange,
  defaultOpen,
  notice,
}: {
  label: string;
  value: PartialDate | null;
  today: string;
  onChange: (value: PartialDate | null) => void;
  defaultOpen?: boolean;
  notice?: string | null;
}) {
  const id = useId();
  const current = dateChoice(value, today);
  const shown = value && current !== "today" && current !== "yesterday" ? formatPartialDate(value, today) : dateChoiceLabels[current];
  return (
    <li>
      <Disclosure
        defaultOpen={defaultOpen}
        triggerClassName="min-h-12 px-4 transition-colors hover:bg-fill-4"
        contentClassName="px-4 pb-3.5"
        summary={
          <span id={id} className="text-body text-label">
            {label}
          </span>
        }
        meta={<span className="text-body">{shown}</span>}
      >
        <div role="group" aria-labelledby={id} className="flex flex-wrap gap-2">
          {(Object.keys(dateChoiceLabels) as DateChoice[]).map((choice) =>
            choice === "day" || choice === "month" || choice === "year" ? (
              <PickedChip key={choice} choice={choice} selected={choice === current} value={value} today={today} onChange={onChange} />
            ) : (
              <Chip key={choice} selected={choice === current} onClick={() => onChange(chooseDate(choice, value, today))}>
                {dateChoiceLabels[choice]}
              </Chip>
            ),
          )}
        </div>
      </Disclosure>
      {notice && (
        <p role="status" className="tone-warning tone-text px-4 pb-3 text-footnote">
          {notice}
        </p>
      )}
    </li>
  );
}
