import { dayDistance } from './club-view';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const dayMonthFormat = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });
const dayMonthYearFormat = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
const longDayFormat = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long' });
const longDayYearFormat = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });

const clean = (text: string) => text.replace(/\./g, '');

export function formatRelative(value: string | Date, now = new Date()): string {
  const date = new Date(value);
  const elapsed = now.getTime() - date.getTime();
  if (elapsed < MINUTE) return 'agora';
  if (elapsed < HOUR) return `há ${Math.floor(elapsed / MINUTE)} min`;
  const days = dayDistance(date, now);
  if (days === 0) return `há ${Math.floor(elapsed / HOUR)} h`;
  if (days === -1) return 'ontem';
  if (days > -7) return `há ${-days} dias`;
  return clean((date.getFullYear() === now.getFullYear() ? dayMonthFormat : dayMonthYearFormat).format(date));
}

export function formatDayHeading(value: string | Date, now = new Date()): string {
  const date = new Date(value);
  const days = dayDistance(date, now);
  if (days === 0) return 'Hoje';
  if (days === -1) return 'Ontem';
  if (days === 1) return 'Amanhã';
  return (date.getFullYear() === now.getFullYear() ? longDayFormat : longDayYearFormat).format(date);
}
