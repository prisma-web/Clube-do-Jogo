import { monthKey } from '@clube-do-jogo/domain';
import type { CycleState } from '@clube-do-jogo/data';

const ACTIVE_CLUB_PREFIX = '@clube-do-jogo/active-club';
const LEGACY_SELECTED_MONTH_KEY = '@clube-do-jogo/selected-month';

/** The club an account last chose, kept per account so a shared device never mixes members' clubs. */
export function activeClubStorageKey(userId: string): string {
  return `${ACTIVE_CLUB_PREFIX}/${encodeURIComponent(userId)}`;
}

/** Each club has its own cycle calendar, so the browsed month is remembered per club. */
export function selectedMonthStorageKey(clubId: string | null): string {
  return clubId ? `${LEGACY_SELECTED_MONTH_KEY}/${encodeURIComponent(clubId)}` : LEGACY_SELECTED_MONTH_KEY;
}

export interface CycleSelection {
  selectedMonth: string;
  activeMonth: string;
  months: string[];
}

/** Keeps the requested month when the club has that cycle; otherwise the active (or latest) cycle. */
export function resolveCycleSelection(cycles: CycleState | null, requestedMonth: string | null | undefined, now = new Date()): CycleSelection {
  const months = cycles?.months || [];
  const fallback = cycles?.activeMonth || months[0] || monthKey(now);
  const selectedMonth = requestedMonth && months.includes(requestedMonth) ? requestedMonth : fallback;
  return {
    selectedMonth,
    activeMonth: cycles?.activeMonth || selectedMonth,
    months: months.length ? months : [selectedMonth],
  };
}
