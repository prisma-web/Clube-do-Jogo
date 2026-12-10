import { monthKey } from '@clube-do-jogo/domain';
import type { CycleState } from '@clube-do-jogo/data';

const ACTIVE_CLUB_PREFIX = '@clube-do-jogo/active-club';
const LEGACY_SELECTED_MONTH_KEY = '@clube-do-jogo/selected-month';

export function activeClubStorageKey(userId: string): string {
  return `${ACTIVE_CLUB_PREFIX}/${encodeURIComponent(userId)}`;
}

export function selectedMonthStorageKey(clubId: string | null): string {
  return clubId ? `${LEGACY_SELECTED_MONTH_KEY}/${encodeURIComponent(clubId)}` : LEGACY_SELECTED_MONTH_KEY;
}

export interface CycleSelection {
  selectedMonth: string;
  activeMonth: string;
  months: string[];
}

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
