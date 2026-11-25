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
  key: string;
  date: string;
  notes: T[];
}

export interface TimelineSegment<T> {
  key: string;
  label: string | null;
  days: TimelineDay<T>[];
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
): TimelineSegment<T>[] {
  const segments: TimelineSegment<T>[] = [];
  for (const note of [...notes].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const inside = periodsAt(Date.parse(note.createdAt), periods);
    const periodKey = inside.map((period) => `${period.clubId}:${period.month}`).join("|");
    let segment = segments.at(-1);
    if (!segment || segment.key.split("#")[0] !== periodKey) {
      segment = { key: `${periodKey}#${segments.length}`, label: inside.length ? periodLabel(inside) : null, days: [] };
      segments.push(segment);
    }
    const day = dayKey(note.createdAt);
    let bucket = segment.days.at(-1);
    if (!bucket || bucket.key !== day) {
      bucket = { key: day, date: note.createdAt, notes: [] };
      segment.days.push(bucket);
    }
    bucket.notes.push(note);
  }
  return segments;
}
