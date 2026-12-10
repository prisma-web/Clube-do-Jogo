export type ISODate = string;

const WEEK_STARTS_ON = 1;
const LOCALE = 'pt-BR';
const pad = (part: number) => String(part).padStart(2, '0');

export const toISODate = (date: Date): ISODate => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export function fromISODate(value: string | null | undefined): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || '');
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function addDays(value: ISODate, days: number): ISODate {
  const date = fromISODate(value)!;
  date.setDate(date.getDate() + days);
  return toISODate(date);
}

export function addMonths(value: ISODate, months: number): ISODate {
  const date = fromISODate(value)!;
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  date.setDate(Math.min(day, new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()));
  return toISODate(date);
}

export const monthStart = (value: ISODate): ISODate => `${value.slice(0, 7)}-01`;
export const weekdayIndex = (value: ISODate) => (fromISODate(value)!.getDay() - WEEK_STARTS_ON + 7) % 7;
export const todayISODate = () => toISODate(new Date());
export const clampDate = (value: ISODate, min?: ISODate, max?: ISODate): ISODate => (min && value < min ? min : max && value > max ? max : value);

export function calendarWeeks(month: ISODate): ISODate[][] {
  const first = addDays(monthStart(month), -weekdayIndex(monthStart(month)));
  const days = Array.from({ length: 42 }, (_, index) => addDays(first, index));
  return Array.from({ length: 6 }, (_, row) => days.slice(row * 7, row * 7 + 7));
}

export function calendarBounds(month: ISODate, min?: ISODate, max?: ISODate) {
  const start = monthStart(month);
  return { canBack: !min || addDays(start, -1) >= min, canForward: !max || addMonths(start, 1) <= max };
}

const shortFormat = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });
const longFormat = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const monthFormat = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' });
const weekdayNarrow = new Intl.DateTimeFormat(LOCALE, { weekday: 'narrow' });
const weekdayLong = new Intl.DateTimeFormat(LOCALE, { weekday: 'long' });
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const formatPickerDate = (value: ISODate | null | undefined) => {
  const date = fromISODate(value);
  return date ? shortFormat.format(date) : '';
};
export const formatLongDate = (value: ISODate) => longFormat.format(fromISODate(value)!);
export const formatCalendarMonth = (month: ISODate) => capitalize(monthFormat.format(fromISODate(monthStart(month))!));

export function calendarWeekdays(): { narrow: string; long: string }[] {
  const monday = new Date(2024, 0, 1, 12);
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(monday);
    day.setDate(monday.getDate() + index);
    return { narrow: weekdayNarrow.format(day), long: weekdayLong.format(day) };
  });
}

export function dateShortcuts(today: ISODate, min?: ISODate, max?: ISODate): Array<[string, ISODate]> {
  const days: Array<[string, ISODate]> = [['Hoje', today]];
  if (max && max <= today) days.push(['Ontem', addDays(today, -1)]);
  else if (min && min >= today) days.push(['Amanhã', addDays(today, 1)]);
  return days.filter(([, day]) => (!min || day >= min) && (!max || day <= max));
}

export function parseClockText(text: string): number | null {
  const clean = text.trim().toLowerCase().replace(/\s+/g, '');
  if (!clean) return null;
  let hours: number;
  let minutes: number;
  const separated = /^(\d{1,2})(?:[:h.](\d{1,2})?)?(?:min)?$/.exec(clean);
  if (/^\d{3,4}$/.test(clean)) {
    hours = Number(clean.slice(0, -2));
    minutes = Number(clean.slice(-2));
  } else if (separated) {
    hours = Number(separated[1]);
    minutes = Number(separated[2] || 0);
  } else return null;
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

export const formatClockMinutes = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
