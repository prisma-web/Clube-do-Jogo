const clubTimeZone = 'America/Fortaleza';

const dateTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: clubTimeZone,
});

const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: clubTimeZone,
});

const timeFormatter = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: clubTimeZone,
});

const shortDateFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: clubTimeZone,
});

export function formatDate(value?: string | Date | null): string {
  if (!value) return '-';
  return dateFormatter.format(new Date(value)).replace('.', '');
}

export function formatShortDate(value?: string | Date | null): string {
  if (!value) return '-';
  return shortDateFormatter.format(new Date(value));
}

export function formatDateTime(value?: string | Date | null): string {
  if (!value) return '-';
  return dateTimeFormatter.format(new Date(value));
}

export function formatTime(value?: string | Date | null): string {
  if (!value) return '';
  return timeFormatter.format(new Date(value));
}

export function formatMonth(month: string, options: { includeYear?: boolean; capitalize?: boolean } = {}): string {
  const [year, monthNumber] = month.split('-').map(Number);
  const label = new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    ...(options.includeYear === false ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, monthNumber - 1, 1)));
  return options.capitalize === false ? label : label.charAt(0).toUpperCase() + label.slice(1);
}

export function monthKey(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: '2-digit',
    timeZone: clubTimeZone,
  }).formatToParts(date);
  const year = parts.find(part => part.type === 'year')?.value;
  const month = parts.find(part => part.type === 'month')?.value;
  return `${year}-${month}`;
}

export function dayKey(date: string | Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: clubTimeZone,
  }).formatToParts(new Date(date));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function shiftDay(day: string, amount: number): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + amount)).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export function lastDayOfMonth(month: string): string {
  return shiftDay(`${shiftMonth(month, 1)}-01`, -1);
}

export function formatDayMonth(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, date)));
  return `${date} ${monthName.replace('.', '')}`;
}

export function shiftMonth(month: string, amount: number): string {
  const [year, monthNumber] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, monthNumber - 1 + amount, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function isPastMonth(month: string): boolean {
  return month < monthKey();
}

const localClockFormatter = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

export function formatLocalClock(value: string | Date): string {
  return localClockFormatter.format(new Date(value));
}

const DAY_MS = 24 * 60 * 60 * 1000;
const localLongDayFormatter = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long' });
const localLongDayYearFormatter = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });

function localStartOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function localDayDistance(date: Date, now = new Date()): number {
  return Math.round((localStartOfDay(date) - localStartOfDay(now)) / DAY_MS);
}

export function localDayKey(value: string | Date): string {
  const date = new Date(value);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

export function formatDayHeading(value: string | Date, now = new Date()): string {
  const date = new Date(value);
  const days = localDayDistance(date, now);
  if (days === 0) return 'Hoje';
  if (days === -1) return 'Ontem';
  if (days === 1) return 'Amanhã';
  return (date.getFullYear() === now.getFullYear() ? localLongDayFormatter : localLongDayYearFormatter).format(date);
}
