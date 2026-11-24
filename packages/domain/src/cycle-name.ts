/**
 * What the game of a cycle is called, by the cycle's length (the club's `cycle_days`, from 7 to 90):
 * a month-long cycle is "Jogo de novembro", a week "Jogo da semana", and so on for the periods that
 * have a common name; any other length is "Jogo da vez".
 */

const MONTHS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
] as const;

const DAY = 24 * 60 * 60 * 1000;

export type CyclePeriod = 'week' | 'fortnight' | 'month' | 'bimester' | 'quarter' | 'other';

/** The period a cycle covers. A cycle without both dates is an old one, from when every cycle was a month. */
export function cyclePeriod(startedAt?: string | null, endsAt?: string | null): CyclePeriod {
  if (!startedAt || !endsAt) return 'month';
  const days = Math.round((Date.parse(endsAt) - Date.parse(startedAt)) / DAY);
  if (!Number.isFinite(days)) return 'month';
  if (days === 7) return 'week';
  if (days >= 14 && days <= 15) return 'fortnight';
  if (days >= 28 && days <= 31) return 'month';
  if (days >= 59 && days <= 62) return 'bimester';
  if (days >= 89 && days <= 92) return 'quarter';
  return 'other';
}

/** "novembro" (and "novembro de 2026" with the year) from a cycle's `YYYY-MM` key. */
function monthName(month: string, withYear: boolean) {
  const [year, index] = month.split('-').map(Number);
  const name = MONTHS[(index || 1) - 1] ?? MONTHS[0];
  return withYear && year ? `${name} de ${year}` : name;
}

/**
 * "Jogo de novembro", "Jogo da semana", "Jogo da quinzena", "Jogo do bimestre", "Jogo do trimestre" or
 * "Jogo da vez". `withYear` adds the year to the month ("Jogo de novembro de 2026"), for past cycles.
 */
export function cycleGameName(
  cycle: { month: string; started_at?: string | null; ends_at?: string | null },
  { withYear = false }: { withYear?: boolean } = {},
): string {
  switch (cyclePeriod(cycle.started_at, cycle.ends_at)) {
    case 'week':
      return 'Jogo da semana';
    case 'fortnight':
      return 'Jogo da quinzena';
    case 'month':
      return `Jogo de ${monthName(cycle.month, withYear)}`;
    case 'bimester':
      return 'Jogo do bimestre';
    case 'quarter':
      return 'Jogo do trimestre';
    default:
      return 'Jogo da vez';
  }
}
