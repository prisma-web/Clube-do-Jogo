export interface ReleaseRecord {
  date?: string | null;
  precision?: number | null;
  event?: string | null;
  rank?: string | null;
}

export interface DatedGame {
  release_year?: number | null;
  release_date?: string | null;
  awaiting_release?: boolean | null;
}

const PRE_RELEASE = /acesso antecipado|early access|alfa|alpha|beta|demo|an[uú]ncio|announce/i;

export function partialDate({ date, precision }: ReleaseRecord): string[] {
  const match = /^\+?(\d{4})(?:-(\d{2})-(\d{2}))?/.exec(date || '');
  if (!match || !precision || precision < 9 || Number(match[1]) < 1950 || Number(match[1]) > 2100) return [];
  const [, year, month, day] = match;
  if (precision === 9 || !month || month === '00') return [year];
  return [precision === 10 || day === '00' ? `${year}-${month}` : `${year}-${month}-${day}`];
}

function bestRanked<T extends Pick<ReleaseRecord, 'rank'>>(records: readonly T[]): T[] {
  const preferred = records.filter(record => record.rank === 'preferred');
  return preferred.length ? preferred : records.filter(record => record.rank !== 'deprecated');
}

export function announcementDate(claims: readonly ReleaseRecord[]): string | null {
  return bestRanked(claims).flatMap(partialDate).sort(compare)[0] ?? null;
}

export function releaseDates(records: readonly ReleaseRecord[]): { dates: string[]; full: boolean } {
  const releases = records.filter(record => record.rank !== 'deprecated');
  const full = releases.filter(release => release.event === 'Lançamento completo').flatMap(partialDate);
  return full.length
    ? { dates: full, full: true }
    : { dates: releases.filter(release => !PRE_RELEASE.test(release.event || '')).flatMap(partialDate), full: false };
}

export const periodEnd = (date: string) => `${date}~`;
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function releaseDate(releases: readonly ReleaseRecord[], year: number | null | undefined): string | null {
  return releaseDates(releases).dates
    .filter(date => date.startsWith(String(year)))
    .sort((a, b) => compare(periodEnd(a), periodEnd(b)))[0] ?? null;
}

const starts = (game: DatedGame) => game.release_date || String(game.release_year || '');
const ends = (game: DatedGame) => (game.release_date ? periodEnd(game.release_date) : String(game.release_year || ''));

export function isReleased(game: DatedGame, today: string): boolean {
  return Boolean(ends(game)) && ends(game) <= periodEnd(today);
}

export const isUndated = (game: DatedGame) => !ends(game);

export function isUpcoming(game: DatedGame, today: string): boolean {
  return isUndated(game) ? Boolean(game.awaiting_release) : ends(game) > periodEnd(today);
}

const UNDATED_LAST = '~';
export const newestReleaseFirst = (a: DatedGame, b: DatedGame) => compare(starts(b), starts(a));
export const soonestReleaseFirst = (a: DatedGame, b: DatedGame) => compare(ends(a) || UNDATED_LAST, ends(b) || UNDATED_LAST);

export function releaseSql(payload: string) {
  return {
    starts: `COALESCE(${payload}->>'release_date', ${payload}->>'release_year') COLLATE "C"`,
    ends: `COALESCE((${payload}->>'release_date') || '~', ${payload}->>'release_year') COLLATE "C"`,
    upcoming: `COALESCE((${payload}->>'release_date') || '~', ${payload}->>'release_year', CASE WHEN (${payload}->>'awaiting_release')='true' THEN '${UNDATED_LAST}' END) COLLATE "C"`,
  };
}
