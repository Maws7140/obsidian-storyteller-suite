import { afterEach, describe, expect, it } from 'vitest';
import { GREGORIAN_CALENDAR } from '../../src/calendar/builtins';
import { formatInCalendar, parseInCalendar } from '../../src/calendar/CalendarDateText';
import { displayDay, displayMonth, displayMonthDay, displayMonthYear, displayWeekdays, displayYear } from '../../src/calendar/CalendarDisplay';
import { contextualTickLabel } from '../../src/calendar/TimelineAxis';
import { toAbsolute } from '../../src/calendar/CalendarEngine';
import { setLocale } from '../../src/i18n/strings';
import type { CalendarSystem } from '../../src/calendar/types';

const cal = GREGORIAN_CALENDAR;
const date = { year: 3019, month: 0, day: 15 };
const custom: CalendarSystem = { ...cal, id: 'mine', epochLabel: 'AF' };

afterEach(() => setLocale('en'));

describe('dates drawn on screen', () => {
  it('keeps the English wording the timeline already had', () => {
    expect(displayDay(cal, date)).toBe('January 15, 3019');
    expect(displayDay(cal, date, true)).toBe('Jan 15, 3019');
    expect(displayMonthDay(cal, date, true)).toBe('Jan 15');
    expect(displayMonthYear(cal, 3019, 0)).toBe('January 3019');
    expect(displayYear(cal, -43)).toBe('44 BCE');
  });

  it('writes Gregorian dates the Chinese way', () => {
    setLocale('zh');
    expect(displayDay(cal, date)).toBe('3019年1月15日');
    expect(displayMonthYear(cal, 3019, 11)).toBe('3019年12月');
    expect(displayDay(cal, { year: -43, month: 2, day: 15 })).toBe('公元前44年3月15日');
    expect(displayWeekdays(cal, cal.week!.days)[1]).toBe('周一');
    const absoluteDay = toAbsolute(cal, date).absoluteDay;
    expect(contextualTickLabel(cal, { absoluteDay, x: 0, label: '15', level: 'day' }, 0)).toBe('3019年1月15日');
  });

  it('never translates a calendar somebody made', () => {
    setLocale('zh');
    expect(displayMonth(custom, 3019, 0)).toBe('January');
    expect(displayDay(custom, date)).toBe('January 15, 3019 AF');
    expect(displayWeekdays(custom, ['One', 'Two'])).toEqual(['One', 'Two']);
    const edited: CalendarSystem = { ...cal, months: cal.months.map((m, i) => (i === 0 ? { ...m, name: 'Frostmonth' } : m)) };
    expect(displayMonth(edited, 3019, 0)).toBe('Frostmonth');
    expect(displayMonth(edited, 3019, 1)).toBe('2月');
  });

  it('leaves the dates written into notes readable in any language', () => {
    setLocale('zh');
    const text = formatInCalendar(date, cal, 'day');
    expect(text).toBe('January 15, 3019 CE');
    expect(parseInCalendar(text, cal)?.date).toMatchObject(date);
  });
});
