import type { CacheStorage } from '@clube-do-jogo/client';
import type { ClubMembership, ClubRole } from '@clube-do-jogo/data';
import type { Profile } from '@clube-do-jogo/domain';

export interface ClubSessionLoad {
  profile: Profile | null;
  isAdmin: boolean;
  clubRole: ClubRole | null;
  clubs: ClubMembership[];
  clubId: string | null;
  selectedMonth: string;
  activeMonth: string;
  months: string[];
}

interface StoredSession {
  version: number;
  userId: string;
  savedAt: number;
  session: ClubSessionLoad;
}

export const SESSION_SNAPSHOT = { version: 1, maxAge: 3 * 24 * 60 * 60_000 } as const;

const PREFIX = 'clube-do-jogo:session:';

export const sessionSnapshotKey = (userId: string) => `${PREFIX}${userId}`;

const ROLES: readonly unknown[] = ['owner', 'admin', 'member'];

const isText = (value: unknown): value is string => typeof value === 'string';

const isRole = (value: unknown): value is ClubRole => ROLES.includes(value);

function isMembership(value: unknown): value is ClubMembership {
  if (!value || typeof value !== 'object') return false;
  const club: Partial<Record<keyof ClubMembership, unknown>> = value;
  return isText(club.id) && isText(club.name) && isText(club.slug) && isRole(club.role) && isText(club.joinedAt);
}

function isProfile(value: unknown, userId: string): value is Profile {
  if (!value || typeof value !== 'object') return false;
  const profile: Partial<Record<keyof Profile, unknown>> = value;
  return profile.id === userId;
}

function sessionOf(value: unknown, userId: string): ClubSessionLoad | null {
  if (!value || typeof value !== 'object') return null;
  const load: Partial<Record<keyof ClubSessionLoad, unknown>> = value;
  const { profile, clubs, clubId, months, clubRole } = load;
  if (profile !== null && !isProfile(profile, userId)) return null;
  if (!Array.isArray(clubs) || !clubs.every(isMembership)) return null;
  if (clubId !== null && !(isText(clubId) && clubs.some((club) => club.id === clubId))) return null;
  if (clubRole !== null && !isRole(clubRole)) return null;
  if (!Array.isArray(months) || !months.every(isText) || !isText(load.selectedMonth) || !isText(load.activeMonth)) return null;
  if (typeof load.isAdmin !== 'boolean') return null;
  return {
    profile,
    isAdmin: load.isAdmin,
    clubRole,
    clubs,
    clubId,
    selectedMonth: load.selectedMonth,
    activeMonth: load.activeMonth,
    months,
  };
}

export function readSessionSnapshot(storage: CacheStorage, userId: string, now = Date.now()): ClubSessionLoad | null {
  let stored: unknown;
  try {
    stored = JSON.parse(storage.getItem(sessionSnapshotKey(userId)) ?? 'null');
  } catch {
    return null;
  }
  if (!stored || typeof stored !== 'object') return null;
  const entry: Partial<Record<keyof StoredSession, unknown>> = stored;
  if (entry.version !== SESSION_SNAPSHOT.version || entry.userId !== userId) return null;
  if (typeof entry.savedAt !== 'number' || now - entry.savedAt > SESSION_SNAPSHOT.maxAge) return null;
  return sessionOf(entry.session, userId);
}

export function forgetSessionSnapshots(storage: CacheStorage, keep: string | null = null): void {
  for (const key of storage.keys()) {
    if (key.startsWith(PREFIX) && key !== (keep && sessionSnapshotKey(keep))) storage.removeItem(key);
  }
}

export function writeSessionSnapshot(storage: CacheStorage, userId: string, session: ClubSessionLoad, now = Date.now()): void {
  forgetSessionSnapshots(storage, userId);
  const entry: StoredSession = { version: SESSION_SNAPSHOT.version, userId, savedAt: now, session };
  storage.setItem(sessionSnapshotKey(userId), JSON.stringify(entry));
}
