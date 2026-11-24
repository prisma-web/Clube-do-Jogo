/**
 * Dates as people read them in the club screens: relative for what just happened ("agora", "há 5 min"),
 * calendar words for the near days ("hoje", "amanhã", "ontem") and a short date for the rest.
 * Everything is shown in the device's time zone, like a calendar app.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const timeFormat = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const dayMonthFormat = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short" });
const dayMonthYearFormat = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", year: "numeric" });
const longDayFormat = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long" });
const longDayYearFormat = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", year: "numeric" });
const weekdayFormat = new Intl.DateTimeFormat("pt-BR", { weekday: "short" });
const weekdayLongFormat = new Intl.DateTimeFormat("pt-BR", { weekday: "long" });
const monthShortFormat = new Intl.DateTimeFormat("pt-BR", { month: "short" });

const clean = (text: string) => text.replace(/\./g, "");

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Whole calendar days from `now` to `date` (0 = today, 1 = tomorrow, -1 = yesterday). */
export function dayDistance(date: Date, now = new Date()) {
  return Math.round((startOfDay(date) - startOfDay(now)) / DAY);
}

export function formatClock(value: string | Date) {
  return timeFormat.format(new Date(value));
}

/** "agora", "há 5 min", "há 3 h", "ontem", "12 de nov", "12 de nov de 2025". */
export function formatRelative(value: string | Date, now = new Date()) {
  const date = new Date(value);
  const elapsed = now.getTime() - date.getTime();
  if (elapsed < MINUTE) return "agora";
  if (elapsed < HOUR) return `há ${Math.floor(elapsed / MINUTE)} min`;
  const days = dayDistance(date, now);
  if (days === 0) return `há ${Math.floor(elapsed / HOUR)} h`;
  if (days === -1) return "ontem";
  if (days > -7) return `há ${-days} dias`;
  return clean((date.getFullYear() === now.getFullYear() ? dayMonthFormat : dayMonthYearFormat).format(date));
}

/** Time of a chat message: the clock today, "ontem 14:32", then "12 de nov 14:32". */
export function formatMessageTime(value: string | Date, now = new Date()) {
  const date = new Date(value);
  const elapsed = now.getTime() - date.getTime();
  if (elapsed < MINUTE) return "agora";
  if (elapsed < HOUR) return `há ${Math.floor(elapsed / MINUTE)} min`;
  const days = dayDistance(date, now);
  if (days === 0) return formatClock(date);
  if (days === -1) return `ontem ${formatClock(date)}`;
  return `${clean(dayMonthFormat.format(date))} ${formatClock(date)}`;
}

/** Heading of a day in a list grouped by day: "Hoje", "Ontem", "18 de novembro". */
export function formatDayHeading(value: string | Date, now = new Date()) {
  const date = new Date(value);
  const days = dayDistance(date, now);
  if (days === 0) return "Hoje";
  if (days === -1) return "Ontem";
  if (days === 1) return "Amanhã";
  return (date.getFullYear() === now.getFullYear() ? longDayFormat : longDayYearFormat).format(date);
}

/** A stable key for the calendar day of a timestamp, in the device's time zone. */
export function dayKey(value: string | Date) {
  const date = new Date(value);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

/** "sáb, 30 de nov · 19:30" (with the year when it is not the current one). */
export function formatEventDate(value: string | Date, now = new Date()) {
  const date = new Date(value);
  const day = clean((date.getFullYear() === now.getFullYear() ? dayMonthFormat : dayMonthYearFormat).format(date));
  return `${clean(weekdayFormat.format(date))}, ${day} · ${formatClock(date)}`;
}

/** "sáb · 19:30", for rows that already show the day in a calendar tile. */
export function formatWeekdayTime(value: string | Date) {
  const date = new Date(value);
  return `${clean(weekdayFormat.format(date))} · ${formatClock(date)}`;
}

/** "sábado, 30 de novembro às 19:30" */
export function formatEventDateLong(value: string | Date, now = new Date()) {
  const date = new Date(value);
  const day = (date.getFullYear() === now.getFullYear() ? longDayFormat : longDayYearFormat).format(date);
  return `${weekdayLongFormat.format(date)}, ${day} às ${formatClock(date)}`;
}

/** How far an event is: "hoje", "amanhã", "em 6 dias", "há 3 dias". */
export function formatEventDistance(value: string | Date, now = new Date()) {
  const days = dayDistance(new Date(value), now);
  if (days === 0) return "hoje";
  if (days === 1) return "amanhã";
  if (days === -1) return "ontem";
  return days > 0 ? `em ${days} dias` : `há ${-days} dias`;
}

/** The two lines of a calendar tile: day number and short month ("30", "NOV"). */
export function calendarTile(value: string | Date) {
  const date = new Date(value);
  return { day: String(date.getDate()), month: clean(monthShortFormat.format(date)).toUpperCase() };
}

/** How long until an instant, for expiries: "30 min", "5 h", "3 dias". Null when it has passed. */
export function formatRemaining(value: string | Date, now = new Date()) {
  const left = new Date(value).getTime() - now.getTime();
  if (left <= 0) return null;
  if (left < HOUR) return `${Math.max(1, Math.round(left / MINUTE))} min`;
  if (left < 2 * DAY) return `${Math.round(left / HOUR)} h`;
  return `${Math.round(left / DAY)} dias`;
}

/** Value for `<input type="datetime-local">` in the device's time zone. */
export function toLocalInputValue(value: string | Date | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** ISO instant of a `datetime-local` value (read in the device's time zone), or null. */
export function fromLocalInputValue(value: string) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
