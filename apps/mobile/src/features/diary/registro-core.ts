import {
  dateChoice,
  dateChoiceLabels,
  formatPartialDate,
  GAME_STATUS_LABELS,
  latestRegistro,
  parseDay,
  registroEnd,
  registroStart,
  type GameLog,
  type GameRegistros,
  type PartialDate,
} from '@clube-do-jogo/domain';

const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });
const shortMonth = new Intl.DateTimeFormat('pt-BR', { month: 'short' });

export function entryDay(entry: GameLog, caption: 'weekday' | 'month'): { number: string; caption: string } {
  const when = registroEnd(entry) ?? registroStart(entry);
  if (!when) return { number: '–', caption: '' };
  if (when.precision === 'year') return { number: '–', caption: when.date.slice(0, 4) };
  const day = parseDay(when.date);
  const format = when.precision === 'month' || caption === 'month' ? shortMonth : weekday;
  return { number: when.precision === 'day' ? String(day.getDate()) : '–', caption: format.format(day).replace('.', '') };
}

export function withoutRegistro(registros: readonly GameLog[], id: string): GameRegistros {
  const rest = registros.filter(registro => registro.id !== id);
  return { status: latestRegistro(rest)?.status_after ?? null, registros: rest };
}

export function dateText(date: PartialDate | null, today: string): string {
  const choice = dateChoice(date, today);
  if (!date || choice === 'today' || choice === 'yesterday') return dateChoiceLabels[choice];
  const text = formatPartialDate(date, today);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function registroDetail({ status_after, platform, review }: Pick<GameLog, 'status_after' | 'platform' | 'review'>): string {
  if (review) return `“${review}”`;
  return [status_after && GAME_STATUS_LABELS[status_after], platform].filter(Boolean).join(' · ');
}
