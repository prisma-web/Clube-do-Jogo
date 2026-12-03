export interface ReleaseRecord {
  date?: string | null;
  precision?: number | null;
  event?: string | null;
}

export interface DatedGame {
  release_year?: number | null;
  release_date?: string | null;
}

const PRE_RELEASE = /acesso antecipado|early access|alfa|alpha|beta|demo|an[uú]ncio|announce/i;

function partialDate({ date, precision }: ReleaseRecord): string[] {
  const match = /^\+?(\d{4})(?:-(\d{2})-(\d{2}))?/.exec(date || '');
  if (!match || !precision || precision < 9 || Number(match[1]) < 1950 || Number(match[1]) > 2100) return [];
  const [, year, month, day] = match;
  if (precision === 9 || !month || month === '00') return [year];
  return [precision === 10 || day === '00' ? `${year}-${month}` : `${year}-${month}-${day}`];
}

export function releaseDates(releases: readonly ReleaseRecord[]): { dates: string[]; full: boolean } {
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

export function isUpcoming(game: DatedGame, today: string): boolean {
  return ends(game) > periodEnd(today);
}

export const newestReleaseFirst = (a: DatedGame, b: DatedGame) => compare(starts(b), starts(a));
export const soonestReleaseFirst = (a: DatedGame, b: DatedGame) => compare(ends(a), ends(b));

export function releaseSql(payload: string) {
  return {
    starts: `COALESCE(${payload}->>'release_date', ${payload}->>'release_year') COLLATE "C"`,
    ends: `COALESCE((${payload}->>'release_date') || '~', ${payload}->>'release_year') COLLATE "C"`,
  };
}
