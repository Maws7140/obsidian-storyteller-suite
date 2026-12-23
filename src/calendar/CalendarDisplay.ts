/**
 * Dates as they are drawn on screen, in the interface language.
 *
 * Kept apart from CalendarDateText on purpose: that module writes dates into
 * notes and reads them back, so its month names must not follow the language.
 * Only the built-in Gregorian calendar is translated. Every other calendar's
 * names belong to whoever made it.
 */
import { t } from '../i18n/strings';
import { GREGORIAN_CALENDAR } from './builtins';
import { monthsInYear } from './CalendarEngine';
import { formatCalendarYear } from './CalendarDateText';
import type { CalendarDate, CalendarSystem } from './types';

const isGregorian = (cal: CalendarSystem): boolean => cal.id === GREGORIAN_CALENDAR.id;

function gregorianMonths(): string[] {
  return [
    t('monthJanuary'), t('monthFebruary'), t('monthMarch'), t('monthApril'), t('monthMay'), t('monthJune'),
    t('monthJuly'), t('monthAugust'), t('monthSeptember'), t('monthOctober'), t('monthNovember'), t('monthDecember'),
  ];
}

function gregorianShortMonths(): string[] {
  return [
    t('monthShortJan'), t('monthShortFeb'), t('monthShortMar'), t('monthShortApr'), t('monthShortMay'), t('monthShortJun'),
    t('monthShortJul'), t('monthShortAug'), t('monthShortSep'), t('monthShortOct'), t('monthShortNov'), t('monthShortDec'),
  ];
}

/** A month's name, or its abbreviation when `short` is set and it has one. */
export function displayMonth(cal: CalendarSystem, year: number, month: number, short = false): string {
  const def = monthsInYear(cal, year)[month];
  // A vault can hold an edited copy of the built-in calendar under the same
  // id, so a name is only translated while it is still the built-in one.
  if (isGregorian(cal) && def && def.name === GREGORIAN_CALENDAR.months[month]?.name) {
    return (short ? gregorianShortMonths() : gregorianMonths())[month];
  }
  return (short && def?.abbr) || def?.name || t('calendarMonthNumber', month + 1);
}

/** A year for an axis or a card. Years at or before zero are named as BCE on the Gregorian calendar. */
export function displayYear(cal: CalendarSystem, year: number): string {
  return isGregorian(cal) && year <= 0 ? t('dateYearBce', 1 - year) : formatCalendarYear(cal, year);
}

/** "January 15" */
export function displayMonthDay(cal: CalendarSystem, date: CalendarDate, short = false): string {
  const month = displayMonth(cal, date.year, date.month, short);
  return isGregorian(cal) ? t('dateMonthDay', month, date.day) : `${month} ${date.day}`;
}

/** "January 3019" */
export function displayMonthYear(cal: CalendarSystem, year: number, month: number): string {
  const name = displayMonth(cal, year, month);
  const yearText = displayYear(cal, year);
  return isGregorian(cal) ? t('dateMonthYear', name, yearText) : `${name} ${yearText}`;
}

/** "January 15, 3019" */
export function displayDay(cal: CalendarSystem, date: CalendarDate, short = false): string {
  const month = displayMonth(cal, date.year, date.month, short);
  const year = displayYear(cal, date.year);
  return isGregorian(cal) ? t('dateMonthDayYear', month, date.day, year) : `${month} ${date.day}, ${year}`;
}

/** The built-in week in the interface language, or the calendar's own day names. */
export function displayWeekdays(cal: CalendarSystem, names: string[]): string[] {
  if (!isGregorian(cal)) return names;
  const translated = [
    t('weekdaySunday'), t('weekdayMonday'), t('weekdayTuesday'), t('weekdayWednesday'),
    t('weekdayThursday'), t('weekdayFriday'), t('weekdaySaturday'),
  ];
  const builtIn = GREGORIAN_CALENDAR.week?.days ?? [];
  return names.map((name, index) => (name === builtIn[index] ? translated[index] : name));
}
