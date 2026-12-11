import { CLUB_OPEN_FAILED, monthKey } from '@clube-do-jogo/domain';
import { DEMO_CLUB, type ClubMembership, type ClubRole, type CycleState } from '@clube-do-jogo/data';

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

export function demoClubSelection(): { clubs: ClubMembership[]; clubId: string } {
  return { clubs: [DEMO_CLUB], clubId: DEMO_CLUB.id };
}

export type ClubScopeTarget = { kind: 'root' } | { kind: 'scoped'; club: ClubMembership } | { kind: 'missing' };

export function clubScopeTarget(root: { clubs: readonly ClubMembership[]; clubId: string | null }, slug: string): ClubScopeTarget {
  const club = root.clubs.find((item) => item.slug === slug);
  if (!club) return { kind: 'missing' };
  return club.id === root.clubId ? { kind: 'root' } : { kind: 'scoped', club };
}

export interface ClubScopeLoad extends CycleSelection {
  clubRole: ClubRole | null;
  isAdmin: boolean;
}

interface ScopedFields extends CycleSelection {
  ready: boolean;
  error: string | null;
  club: ClubMembership | null;
  clubId: string | null;
  clubRole: ClubRole | null;
  isAdmin: boolean;
  isHistorical: boolean;
}

export function scopedClubSession<T extends ScopedFields>(root: T, club: ClubMembership, load: { data?: ClubScopeLoad; failed: boolean; month: string | null }): T {
  const loaded = load.data;
  const cycles = loaded ?? resolveCycleSelection(null, null);
  const selectedMonth = load.month && cycles.months.includes(load.month) ? load.month : cycles.selectedMonth;
  return {
    ...root,
    ready: root.ready && (Boolean(loaded) || load.failed),
    error: load.failed ? CLUB_OPEN_FAILED : null,
    club,
    clubId: club.id,
    clubRole: loaded?.clubRole ?? null,
    isAdmin: loaded?.isAdmin ?? false,
    selectedMonth,
    activeMonth: cycles.activeMonth,
    months: cycles.months,
    isHistorical: selectedMonth !== cycles.activeMonth,
  };
}

export function isSwitchingClub(state: { switchingClubId: string | null; club: ClubMembership | null }, slug?: string): boolean {
  return !slug && state.switchingClubId !== null && state.switchingClubId !== state.club?.id;
}
