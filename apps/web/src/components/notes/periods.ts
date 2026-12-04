import { notesTimeline, type GameLog, type NoteSeparator } from "@clube-do-jogo/domain";
import { dayKey } from "../../lib/when";

export interface CyclePeriod {
  clubId: string;
  clubName: string;
  month: string;
  startedAt: string;
  endedAt: string | null;
}

export interface TimelineNote {
  id: string;
  createdAt: string;
}

export interface TimelineDay<T> {
  kind: "day";
  key: string;
  date: string;
  notes: T[];
}

export interface TimelineSegment<T> {
  key: string;
  label: string | null;
  entries: Array<TimelineDay<T> | NoteSeparator>;
}

const monthNames = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export function shortCycleMonth(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  const name = monthNames[(monthNumber || 0) - 1];
  return name && year ? `${name} ${year}` : month;
}

function joinNames(names: string[]) {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;
}

function periodsAt(time: number, periods: readonly CyclePeriod[]) {
  return periods
    .filter((period) => {
      const start = Date.parse(period.startedAt);
      const end = period.endedAt ? Date.parse(period.endedAt) : Infinity;
      return Number.isFinite(start) && time >= start && time < end;
    })
    .sort((a, b) => a.clubName.localeCompare(b.clubName, "pt-BR") || a.month.localeCompare(b.month));
}

export function periodLabel(periods: readonly CyclePeriod[]) {
  const months = [...new Set(periods.map((period) => shortCycleMonth(period.month)))];
  const clubs = [...new Set(periods.map((period) => period.clubName))];
  return `Durante o ciclo de ${joinNames(clubs)} · ${months.join(" e ")}`;
}

export function buildTimeline<T extends TimelineNote>(
  notes: readonly T[],
  periods: readonly CyclePeriod[],
  registros: readonly GameLog[] = [],
): TimelineSegment<T>[] {
  const segments: TimelineSegment<T>[] = [];
  const keyOf = (inside: readonly CyclePeriod[]) => inside.map((period) => `${period.clubId}:${period.month}`).join("|");
  const items = notesTimeline(notes, registros).map((item) => {
    const inside = periodsAt(Date.parse(item.kind === "note" ? item.note.createdAt : `${item.date.date}T12:00`), periods);
    return { item, inside, key: keyOf(inside) };
  });
  const noted = new Set(items.filter(({ item }) => item.kind === "note").map(({ key }) => key));
  for (const { item, inside, key } of items) {
    const periodKey = noted.has(key) ? key : "";
    let segment = segments.at(-1);
    if (!segment || segment.key.split("#")[0] !== periodKey) {
      segment = { key: `${periodKey}#${segments.length}`, label: periodKey ? periodLabel(inside) : null, entries: [] };
      segments.push(segment);
    }
    if (item.kind === "separator") {
      segment.entries.push(item);
      continue;
    }
    const day = dayKey(item.note.createdAt);
    const last = segment.entries.at(-1);
    if (last?.kind === "day" && last.key === day) last.notes.push(item.note);
    else segment.entries.push({ kind: "day", key: day, date: item.note.createdAt, notes: [item.note] });
  }
  return segments;
}
