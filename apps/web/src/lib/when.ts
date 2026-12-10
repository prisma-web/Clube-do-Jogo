import { formatDayHeading, formatLocalClock, localDayDistance, localDayKey } from "@clube-do-jogo/domain/dates";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const dayMonthFormat = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short" });
const dayMonthYearFormat = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", year: "numeric" });
const longDayFormat = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long" });
const longDayYearFormat = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", year: "numeric" });
const weekdayFormat = new Intl.DateTimeFormat("pt-BR", { weekday: "short" });
const weekdayLongFormat = new Intl.DateTimeFormat("pt-BR", { weekday: "long" });
const monthShortFormat = new Intl.DateTimeFormat("pt-BR", { month: "short" });

const clean = (text: string) => text.replace(/\./g, "");

export { formatDayHeading, formatLocalClock as formatClock, localDayDistance as dayDistance, localDayKey as dayKey };


export function formatRelative(value: string | Date, now = new Date()) {
  const date = new Date(value);
  const elapsed = now.getTime() - date.getTime();
  if (elapsed < MINUTE) return "agora";
  if (elapsed < HOUR) return `há ${Math.floor(elapsed / MINUTE)} min`;
  const days = localDayDistance(date, now);
  if (days === 0) return `há ${Math.floor(elapsed / HOUR)} h`;
  if (days === -1) return "ontem";
  if (days > -7) return `há ${-days} dias`;
  return clean((date.getFullYear() === now.getFullYear() ? dayMonthFormat : dayMonthYearFormat).format(date));
}

export function formatEventDate(value: string | Date, now = new Date()) {
  const date = new Date(value);
  const day = clean((date.getFullYear() === now.getFullYear() ? dayMonthFormat : dayMonthYearFormat).format(date));
  return `${clean(weekdayFormat.format(date))}, ${day} · ${formatLocalClock(date)}`;
}

export function formatWeekdayTime(value: string | Date) {
  const date = new Date(value);
  return `${clean(weekdayFormat.format(date))}, ${formatLocalClock(date)}`;
}

export function formatEventDateLong(value: string | Date, now = new Date()) {
  const date = new Date(value);
  const day = (date.getFullYear() === now.getFullYear() ? longDayFormat : longDayYearFormat).format(date);
  return `${weekdayLongFormat.format(date)}, ${day} às ${formatLocalClock(date)}`;
}

export function formatEventDistance(value: string | Date, now = new Date()) {
  const days = localDayDistance(new Date(value), now);
  if (days === 0) return "hoje";
  if (days === 1) return "amanhã";
  if (days === -1) return "ontem";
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
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromLocalInputValue(value: string) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
