/**
 * The notes timeline: notes grouped by day, and runs of notes written while the game was the cycle game
 * of one of the person's clubs marked as a period ("Durante o ciclo de <Clube> · nov 2026"). Pure, so it
 * can be tested without a browser. Notes never belong to a club: the period is only a marker.
 */
import { dayKey } from "../../lib/when";

/** A cycle of one of the person's clubs in which this game was the cycle game. */
export interface CyclePeriod {
  clubId: string;
  clubName: string;
  /** "2026-11". */
  month: string;
  startedAt: string;
  /** When the cycle closed (or was due to end); null while it is open. */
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
  /** "Durante o ciclo de Clube A · nov 2026"; null outside every cycle. */
  label: string | null;
  days: TimelineDay<T>[];
}

const monthNames = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "2026-11" → "nov 2026". */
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

/** "Durante o ciclo de Clube A · nov 2026", or "Durante o ciclo de Clube A e Clube B · nov 2026". */
export function periodLabel(periods: readonly CyclePeriod[]) {
  const months = [...new Set(periods.map((period) => shortCycleMonth(period.month)))];
  const clubs = [...new Set(periods.map((period) => period.clubName))];
  return `Durante o ciclo de ${joinNames(clubs)} · ${months.join(" e ")}`;
}

/** Notes in creation order, cut into period segments and, inside each, into calendar days. */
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
