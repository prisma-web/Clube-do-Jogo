const MONTHS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
] as const;

const DAY = 24 * 60 * 60 * 1000;

export type CyclePeriod = 'week' | 'fortnight' | 'month' | 'bimester' | 'quarter' | 'other';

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

function monthName(month: string, withYear: boolean) {
  const [year, index] = month.split('-').map(Number);
  const name = MONTHS[(index || 1) - 1] ?? MONTHS[0];
  return withYear && year ? `${name} de ${year}` : name;
}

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
