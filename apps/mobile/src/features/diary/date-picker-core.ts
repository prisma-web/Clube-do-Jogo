import { formatMonth, formatPartialDate, shiftMonth, type DatePrecision, type PartialDate } from '@clube-do-jogo/domain';

export interface PickerCell {
  date: string;
  label: string;
  spoken: string;
  selected: boolean;
  disabled: boolean;
}

export interface PickerPage {
  title: string;
  cells: Array<PickerCell | null>;
  hasPrevious: boolean;
  hasNext: boolean;
}

const FIRST_YEAR = 1971;
const YEARS_IN_PAGE = 12;
const DAY_CELLS = 42;
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'] as const;
const UNIT_LENGTH: Record<DatePrecision, number> = { day: 10, month: 7, year: 4 };
const two = (value: number) => String(value).padStart(2, '0');

function firstYear(date: string): number {
  return Math.floor(Number(date.slice(0, 4)) / YEARS_IN_PAGE) * YEARS_IN_PAGE;
}

function pageDates(level: DatePrecision, shown: string): Array<[date: string, label: string] | null> {
  const year = Number(shown.slice(0, 4));
  if (level === 'year') {
    return Array.from({ length: YEARS_IN_PAGE }, (_, place) => [`${firstYear(shown) + place}-01-01`, String(firstYear(shown) + place)]);
  }
  if (level === 'month') return MONTHS.map((label, place) => [`${year}-${two(place + 1)}-01`, label]);
  const month = Number(shown.slice(5, 7));
  const blanks = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Array.from({ length: DAY_CELLS }, (_, place) => {
    const day = place - blanks + 1;
    return day < 1 || day > days ? null : [`${shown.slice(0, 7)}-${two(day)}`, String(day)];
  });
}

export function turnPage(level: DatePrecision, shown: string, direction: 1 | -1): string {
  const months = level === 'day' ? 1 : level === 'month' ? 12 : YEARS_IN_PAGE * 12;
  return `${shiftMonth(shown.slice(0, 7), months * direction)}-01`;
}

export function pickerPage(level: DatePrecision, shown: string, value: PartialDate | null, today: string): PickerPage {
  const length = UNIT_LENGTH[level];
  const dates = pageDates(level, shown);
  const days = dates.flatMap(cell => (cell ? [cell[0]] : []));
  const years = `${firstYear(shown)} a ${firstYear(shown) + YEARS_IN_PAGE - 1}`;
  return {
    title: level === 'day' ? formatMonth(shown.slice(0, 7)) : level === 'month' ? shown.slice(0, 4) : years,
    hasPrevious: Number(days[0].slice(0, 4)) > FIRST_YEAR || (level === 'day' && days[0].slice(5, 7) !== '01'),
    hasNext: days[days.length - 1].slice(0, length) < today.slice(0, length),
    cells: dates.map(cell => cell && {
      date: cell[0],
      label: cell[1],
      spoken: formatPartialDate({ date: cell[0], precision: level }, today),
      selected: value?.date.slice(0, length) === cell[0].slice(0, length),
      disabled: cell[0] < `${FIRST_YEAR}` || cell[0].slice(0, length) > today.slice(0, length),
    }),
  };
}
