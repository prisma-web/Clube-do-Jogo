import { dateTimeFieldLabels } from './labels';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const timeFormat = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dayMonthFormat = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });
const dayMonthYearFormat = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
const longDayFormat = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long' });
const longDayYearFormat = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
const weekdayFormat = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });
const weekdayLongFormat = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' });
const monthShortFormat = new Intl.DateTimeFormat('pt-BR', { month: 'short' });
const numericDayFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const shortDateTimeFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

const clean = (text: string) => text.replace(/\./g, '');
const pad = (part: number) => String(part).padStart(2, '0');

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function dayDistance(date: Date, now = new Date()) {
  return Math.round((startOfDay(date) - startOfDay(now)) / DAY);
}

export function formatClock(value: string | Date) {
  return timeFormat.format(new Date(value));
}

export function formatRelative(value: string | Date, now = new Date()) {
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

export function formatDayHeading(value: string | Date, now = new Date()) {
  const date = new Date(value);
  const days = dayDistance(date, now);
  if (days === 0) return 'Hoje';
  if (days === -1) return 'Ontem';
  if (days === 1) return 'Amanhã';
  return (date.getFullYear() === now.getFullYear() ? longDayFormat : longDayYearFormat).format(date);
}

export function dayKey(value: string | Date) {
  const date = new Date(value);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

export function formatEventDate(value: string | Date, now = new Date()) {
  const date = new Date(value);
  const day = clean((date.getFullYear() === now.getFullYear() ? dayMonthFormat : dayMonthYearFormat).format(date));
  return `${clean(weekdayFormat.format(date))}, ${day} · ${formatClock(date)}`;
}

export function formatWeekdayTime(value: string | Date) {
  const date = new Date(value);
  return `${clean(weekdayFormat.format(date))}, ${formatClock(date)}`;
}

export function formatEventDateLong(value: string | Date, now = new Date()) {
  const date = new Date(value);
  const day = (date.getFullYear() === now.getFullYear() ? longDayFormat : longDayYearFormat).format(date);
  return `${weekdayLongFormat.format(date)}, ${day} às ${formatClock(date)}`;
}

export function formatEventDistance(value: string | Date, now = new Date()) {
  const days = dayDistance(new Date(value), now);
  if (days === 0) return 'hoje';
  if (days === 1) return 'amanhã';
  if (days === -1) return 'ontem';
  return days > 0 ? `em ${days} dias` : `há ${-days} dias`;
}

export function calendarTile(value: string | Date) {
  const date = new Date(value);
  return { day: String(date.getDate()), month: clean(monthShortFormat.format(date)).toUpperCase() };
}

export function formatRemaining(value: string | Date, now = new Date()) {
  const left = new Date(value).getTime() - now.getTime();
  if (left <= 0) return null;
  if (left < HOUR) return `${Math.max(1, Math.round(left / MINUTE))} min`;
  if (left < 2 * DAY) return `${Math.round(left / HOUR)} h`;
  return `${Math.round(left / DAY)} dias`;
}

export function toLocalInputValue(value: string | Date | null | undefined) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const LOCAL_INPUT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

export function localInputToDate(value: string | null | undefined): Date | null {
  const parts = value ? LOCAL_INPUT.exec(value) : null;
  if (!parts) return null;
  const [year, month, day, hours, minutes] = parts.slice(1).map(Number);
  if (month < 1 || month > 12 || hours > 23 || minutes > 59) return null;
  const date = new Date(year, month - 1, day, hours, minutes);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

export function fromLocalInputValue(value: string) {
  return localInputToDate(value)?.toISOString() ?? null;
}

export function parseClockTime(text: string): number | null {
  const clean = text.trim().toLowerCase().replace(/\s+/g, '');
  if (!clean) return null;
  let hours: number;
  let minutes: number;
  const separated = /^(\d{1,2})(?:h(?:(\d{2})(?:min)?)?|[:.](\d{2})(?:min)?)?$/.exec(clean);
  const digits = /^\d{3,4}$/.test(clean);
  if (digits) {
    hours = Number(clean.slice(0, -2));
    minutes = Number(clean.slice(-2));
  } else if (separated) {
    hours = Number(separated[1]);
    minutes = Number(separated[2] ?? separated[3] ?? 0);
  } else return null;
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

export function formatClockMinutes(minutes: number): string {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

export function composeDateTime(day: string, time: string): string {
  const minutes = parseClockTime(time);
  return day && minutes !== null ? `${day}T${formatClockMinutes(minutes)}` : '';
}

export function dateTimeFieldError(day: string, time: string, { required, min }: { required?: boolean; min?: string } = {}): string {
  const composed = composeDateTime(day, time);
  if (time && parseClockTime(time) === null) return dateTimeFieldLabels.timeFormat;
  if (day && !time) return dateTimeFieldLabels.timeMissing;
  if (!day && time) return dateTimeFieldLabels.dateMissing;
  if (!day && !time && required) return dateTimeFieldLabels.bothMissing;
  if (composed && min && composed < min) return dateTimeFieldLabels.future;
  return '';
}

export function formatNumericDay(value: string | Date): string {
  return numericDayFormat.format(new Date(value));
}

export function formatShortDateTime(value: string | Date): string {
  return shortDateTimeFormat.format(new Date(value));
}
