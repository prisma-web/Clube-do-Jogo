export type AnnouncementSource = 'wikidata-p6949' | 'wikidata-created';

export const ANNOUNCEMENT_SOURCES: readonly AnnouncementSource[] = ['wikidata-p6949', 'wikidata-created'];

export const ANNOUNCEMENT_WINDOW_DAYS = { home: 90, list: 365 } as const;
export const ANNOUNCEMENTS_HOME_LIMIT = 12;
export const ANNOUNCEMENT_DISCOVERY_DAYS = 30;

export interface AnnouncedRecord {
  announced_at?: string | null;
  announced_source?: AnnouncementSource | null;
}

export interface GameAnnouncement {
  announced_at: string;
  source: AnnouncementSource;
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export const isAnnouncementSource = (value: unknown): value is AnnouncementSource =>
  typeof value === 'string' && (ANNOUNCEMENT_SOURCES as readonly string[]).includes(value);

export function isRecentAnnouncement(game: AnnouncedRecord, today: string, cutoff: string): boolean {
  const at = game.announced_at;
  return typeof at === 'string' && at.length >= 7 && at <= today && at >= cutoff;
}

export const newestAnnouncementFirst = (a: AnnouncedRecord, b: AnnouncedRecord) =>
  compare(b.announced_at || '', a.announced_at || '');

export function gameAnnouncement(game: AnnouncedRecord): GameAnnouncement | null {
  return typeof game.announced_at === 'string' && game.announced_at && isAnnouncementSource(game.announced_source)
    ? { announced_at: game.announced_at, source: game.announced_source }
    : null;
}

export function announcementSql(payload: string) {
  const at = `(${payload}->>'announced_at') COLLATE "C"`;
  return {
    at,
    within: (today: string, cutoff: string) => `${at}>=${cutoff} AND ${at}<=${today} AND length(${payload}->>'announced_at')>=7`,
  };
}
