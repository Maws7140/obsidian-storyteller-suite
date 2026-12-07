import { describe, it, expect } from 'vitest';
import { frontmatterDateText, parseEventDate, toMillis, toDisplay } from '../../src/utils/DateParsing';

describe('DateParsing', () => {
  it('parses ISO date', () => {
    const r = parseEventDate('2024-03-02');
    expect(r.error).toBeUndefined();
    expect(r.start).toBeDefined();
  });

  it('respects custom reference date for relative parsing', () => {
    const ref = new Date('2024-01-15');
    const r = parseEventDate('next Friday', { referenceDate: ref });
    // Not asserting exact millis; just ensure it parsed
    expect(r.error).toBeUndefined();
    expect(r.start).toBeDefined();
    expect(typeof toMillis(r.start)).toBe('number');
  });

  describe('relative date parsing with custom reference', () => {
    it('parses "next week" relative to custom reference date', () => {
      const ref = new Date('2024-01-15'); // Monday
      const r = parseEventDate('next week', { referenceDate: ref });
      expect(r.error).toBeUndefined();
      expect(r.start).toBeDefined();
      
      const refMillis = ref.getTime();
      const parsedMillis = toMillis(r.start);
      if (parsedMillis === undefined) throw new Error('parsedMillis is undefined');
      
      const daysDiff = (parsedMillis - refMillis) / (1000 * 60 * 60 * 24);
      // "next week" should be roughly 7 days in the future
      expect(daysDiff).toBeGreaterThan(5);
      expect(daysDiff).toBeLessThan(10);
    });

    it('parses "last month" relative to custom reference date', () => {
      const ref = new Date('2024-03-15'); // March 15
      const r = parseEventDate('last month', { referenceDate: ref });
      expect(r.error).toBeUndefined();
      expect(r.start).toBeDefined();
      
      const refMillis = ref.getTime();
      const parsedMillis = toMillis(r.start);
      if (parsedMillis === undefined) throw new Error('parsedMillis is undefined');
      
      // Should be in the past
      expect(parsedMillis).toBeLessThan(refMillis);
      
      // Should be roughly 30 days ago
      const daysDiff = Math.abs((parsedMillis - refMillis) / (1000 * 60 * 60 * 24));
      expect(daysDiff).toBeGreaterThan(20);
      expect(daysDiff).toBeLessThan(40);
    });

    it('parses "in 2 years" relative to custom reference date', () => {
      const ref = new Date('2024-01-01');
      const r = parseEventDate('in 2 years', { referenceDate: ref });
      expect(r.error).toBeUndefined();
      expect(r.start).toBeDefined();
      
      // Should be roughly 2 years in the future
      const refMillis = ref.getTime();
      const parsedMillis = toMillis(r.start);
      if (parsedMillis === undefined) throw new Error('parsedMillis is undefined');
      
      const daysDiff = (parsedMillis - refMillis) / (1000 * 60 * 60 * 24);
      // 2 years ≈ 730 days (accounting for leap year)
      expect(daysDiff).toBeGreaterThan(700);
      expect(daysDiff).toBeLessThan(760);
    });

    it('parses "tomorrow" relative to custom reference date', () => {
      const ref = new Date('2024-06-15');
      const r = parseEventDate('tomorrow', { referenceDate: ref });
      expect(r.error).toBeUndefined();
      expect(r.start).toBeDefined();
      
      const refMillis = ref.getTime();
      const parsedMillis = toMillis(r.start);
      if (parsedMillis === undefined) throw new Error('parsedMillis is undefined');
      
      const daysDiff = (parsedMillis - refMillis) / (1000 * 60 * 60 * 24);
      // Should be exactly 1 day in the future
      expect(daysDiff).toBeGreaterThan(0.9);
      expect(daysDiff).toBeLessThan(1.1);
    });

    it('parses "3 days ago" relative to custom reference date', () => {
      const ref = new Date('2024-05-10');
      const r = parseEventDate('3 days ago', { referenceDate: ref });
      expect(r.error).toBeUndefined();
      expect(r.start).toBeDefined();
      
      const refMillis = ref.getTime();
      const parsedMillis = toMillis(r.start);
      if (parsedMillis === undefined) throw new Error('parsedMillis is undefined');
      
      const daysDiff = (refMillis - parsedMillis) / (1000 * 60 * 60 * 24);
      // Should be exactly 3 days in the past
      expect(daysDiff).toBeGreaterThan(2.9);
      expect(daysDiff).toBeLessThan(3.1);
    });
  });

  it('returns error on empty', () => {
    const r = parseEventDate('');
    expect(r.error).toBe('empty');
  });

  describe('unpadded fantasy/historical years', () => {
    it('parses a bare 3-digit year without a leading zero', () => {
      const r = parseEventDate('342');
      expect(r.error).toBeUndefined();
      expect(r.start).toBeDefined();
      expect(r.start?.year).toBe(342);
      expect(r.precision).toBe('year');
    });

    it('parses a bare 1- and 2-digit year', () => {
      expect(parseEventDate('7').start?.year).toBe(7);
      expect(parseEventDate('42').start?.year).toBe(42);
    });

    it('does not misread a bare year as a clock time', () => {
      // "342" must not become 3:42 today (the pre-fix chrono behaviour)
      const r = parseEventDate('342');
      expect(r.precision).toBe('year');
      expect(r.start?.year).toBe(342);
    });

    it('parses an unpadded year-month-day', () => {
      const r = parseEventDate('342-3-1');
      expect(r.error).toBeUndefined();
      expect(r.start?.year).toBe(342);
      expect(r.start?.month).toBe(3);
      expect(r.start?.day).toBe(1);
      expect(r.precision).toBe('day');
    });

    it('parses an unpadded year-month', () => {
      const r = parseEventDate('342-09');
      expect(r.start?.year).toBe(342);
      expect(r.start?.month).toBe(9);
      expect(r.precision).toBe('month');
    });

    it('still parses a normal padded year the same way', () => {
      const r = parseEventDate('0342');
      expect(r.start?.year).toBe(342);
      expect(r.precision).toBe('year');
    });
  });

  describe('date ranges', () => {
    it('parses an unpadded year range with "to" into a span', () => {
      const r = parseEventDate('342 to 367');
      expect(r.error).toBeUndefined();
      expect(r.start?.year).toBe(342);
      expect(r.end?.year).toBe(367);
    });

    it('parses a padded full-date range', () => {
      const r = parseEventDate('0342-03-01 to 0342-09-15');
      expect(r.start?.year).toBe(342);
      expect(r.start?.month).toBe(3);
      expect(r.end?.month).toBe(9);
      expect(r.end?.day).toBe(15);
    });

    it('parses ranges split by "through" and ".."', () => {
      expect(parseEventDate('342 through 367').end?.year).toBe(367);
      expect(parseEventDate('342 .. 367').end?.year).toBe(367);
    });

    it('carries BCE handling into both range endpoints', () => {
      const r = parseEventDate('500 BCE to 400 BCE');
      expect(r.start).toBeDefined();
      expect(r.isBCE).toBe(true);
      expect(r.originalYear).toBe(500);
      const startMillis = toMillis(r.start);
      const endMillis = toMillis(r.end);
      if (startMillis === undefined || endMillis === undefined) throw new Error('range millis undefined');
      expect(startMillis).toBeLessThan(endMillis);
    });
  });

  describe('leap year validation', () => {
    it('accepts Feb 29 in leap year 2024', () => {
      const r = parseEventDate('February 29, 2024');
      expect(r.error).toBeUndefined();
      expect(r.start).toBeDefined();
      expect(r.start?.month).toBe(2);
      expect(r.start?.day).toBe(29);
      expect(r.start?.year).toBe(2024);
    });

    it('rejects Feb 29 in non-leap year 2025', () => {
      const r = parseEventDate('February 29, 2025');
      // Luxon will either error or roll over to March 1
      // Check that it's not exactly Feb 29, 2025
      if (r.start) {
        const actualDate = `${r.start.month}/${r.start.day}/${r.start.year}`;
        expect(actualDate).not.toBe('2/29/2025');
      }
    });

    it('rejects Feb 29 in non-leap year 2023', () => {
      const r = parseEventDate('February 29, 2023');
      if (r.start) {
        const actualDate = `${r.start.month}/${r.start.day}/${r.start.year}`;
        expect(actualDate).not.toBe('2/29/2023');
      }
    });

    it('accepts Feb 29 in leap year 2000 (century divisible by 400)', () => {
      const r = parseEventDate('February 29, 2000');
      expect(r.error).toBeUndefined();
      expect(r.start).toBeDefined();
      expect(r.start?.month).toBe(2);
      expect(r.start?.day).toBe(29);
      expect(r.start?.year).toBe(2000);
    });

    it('rejects Feb 29 in non-leap year 1900 (century not divisible by 400)', () => {
      const r = parseEventDate('February 29, 1900');
      if (r.start) {
        const actualDate = `${r.start.month}/${r.start.day}/${r.start.year}`;
        expect(actualDate).not.toBe('2/29/1900');
      }
    });

    it('handles Feb 28 in non-leap years correctly', () => {
      const r = parseEventDate('February 28, 2025');
      expect(r.error).toBeUndefined();
      expect(r.start).toBeDefined();
      expect(r.start?.month).toBe(2);
      expect(r.start?.day).toBe(28);
      expect(r.start?.year).toBe(2025);
    });
  });

  describe('BCE date parsing', () => {
    it.each([
      ['335-01-02 BCE', -334, 335, 1, 2, 0, 'day'],
      ['1-12-31 BC 18:30', 0, 1, 12, 31, 18, 'time'],
      ['335-01-02T18:30 BCE', -334, 335, 1, 2, 18, 'time'],
      // A hand-written signed year is the BCE year itself, not an astronomical
      // one, so this matches '335-01-02 BCE' above (issue #150).
      ['-335-01-02', -334, 335, 1, 2, 0, 'day'],
      // Six-digit signed years stay astronomical: what the timeline writes on drag.
      ['-000335-01-02', -335, 336, 1, 2, 0, 'day'],
    ])('preserves the full Gregorian date in %s', (input, year, eraYear, month, day, hour, precision) => {
      const parsed = parseEventDate(input, { timezone: 'utc' });
      expect(parsed.start?.toObject()).toMatchObject({ year, month, day, hour });
      expect(parsed.originalYear).toBe(eraYear);
      expect(parsed.precision).toBe(precision);
    });

    it('rejects an impossible full BCE date instead of guessing a different date', () => {
      const parsed = parseEventDate('335-02-30 BCE', { timezone: 'utc' });
      expect(parsed.start).toBeUndefined();
      expect(parsed.error).toBeDefined();
    });

    it('parses BCE year', () => {
      const r = parseEventDate('500 BCE');
      expect(r.error).toBeUndefined();
      expect(r.start).toBeDefined();
      expect(r.isBCE).toBe(true);
      expect(r.originalYear).toBe(500);
    });

    it('parses BCE with different casing', () => {
      const testCases = ['500 BCE', '500 bce', '500 bc', '500 B.C.', '500 b.c.e.'];
      testCases.forEach(dateStr => {
        const r = parseEventDate(dateStr);
        expect(r.error).toBeUndefined();
        expect(r.start).toBeDefined();
        expect(r.isBCE).toBe(true);
        expect(r.originalYear).toBe(500);
      });
    });

    it('parses BCE with month and day', () => {
      const r = parseEventDate('March 15, 500 BCE');

      expect(r.error).toBeUndefined();
      expect(r.start).toBeDefined();
      expect(r.isBCE).toBe(true);
      expect(r.originalYear).toBe(500);
      expect(r.start?.month).toBe(3);
      expect(r.start?.day).toBe(15);
    });

    it('parses BCE with full date', () => {
      const r = parseEventDate('2024-03-02 500 BCE');
      expect(r.error).toBeUndefined();
      expect(r.start).toBeDefined();
      expect(r.isBCE).toBe(true);
      expect(r.originalYear).toBe(500);
    });

    it('converts BCE year to correct JavaScript year', () => {
      const r = parseEventDate('100 BCE');
      expect(r.error).toBeUndefined();
      expect(r.start).toBeDefined();
      // BCE 100 should become year -99 (JavaScript year)
      expect(r.start?.year).toBe(-99);
    });

    it('handles BCE 1 correctly', () => {
      const r = parseEventDate('1 BCE');
      expect(r.error).toBeUndefined();
      expect(r.start).toBeDefined();
      expect(r.isBCE).toBe(true);
      expect(r.originalYear).toBe(1);
      // BCE 1 should become year 0
      expect(r.start?.year).toBe(0);
    });

    it('keeps the minus sign on ISO-style negative years', () => {
      const r = parseEventDate('-3000-01-01', { timezone: 'utc' });
      expect(r.error).toBeUndefined();
      // A hand-written signed year is the BCE year: -3000 is 3000 BCE (year -2999).
      expect(r.start?.year).toBe(-2999);
      expect(r.originalYear).toBe(3000);
      expect(r.start?.month).toBe(1);
      expect(r.start?.day).toBe(1);
      expect(r.start?.hour).toBe(0);
      expect(r.isBCE).toBe(true);
      expect(r.precision).toBe('day');
    });

    it('places a short negative ISO year at the correct negative year', () => {
      const r = parseEventDate('-0044-03-15', { timezone: 'utc' });
      expect(r.start?.year).toBe(-43);
      expect(r.originalYear).toBe(44);
      expect(r.start?.month).toBe(3);
      expect(r.start?.day).toBe(15);
      expect(r.start?.hour).toBe(0);
    });

    it('reads a short signed year as that BCE year, like "44 BCE" (issue #150)', () => {
      const r = parseEventDate('-0044-01-01', { timezone: 'utc' });
      expect(r.start?.year).toBe(parseEventDate('44 BCE', { timezone: 'utc' }).start?.year);
      expect(r.originalYear).toBe(44);
    });

    it('keeps six-digit signed ISO years astronomical (-000043 is 44 BCE)', () => {
      const r = parseEventDate('-000043-01-01', { timezone: 'utc' });
      expect(r.start?.year).toBe(-43);
      expect(r.originalYear).toBe(44);
    });

    it('parses negative ISO years with year-only and year-month precision', () => {
      expect(parseEventDate('-3000', { timezone: 'utc' }).start?.year).toBe(-2999);
      expect(parseEventDate('-3000', { timezone: 'utc' }).precision).toBe('year');
      const ym = parseEventDate('-3000-06', { timezone: 'utc' });
      expect(ym.start?.year).toBe(-2999);
      expect(ym.start?.month).toBe(6);
      expect(ym.precision).toBe('month');
    });

    it('keeps the minus sign on both endpoints of a negative ISO range', () => {
      const r = parseEventDate('-3000-01-01 to -2990-01-01', { timezone: 'utc' });
      expect(r.start?.year).toBe(-2999);
      expect(r.end?.year).toBe(-2989);
      expect(r.isBCE).toBe(true);
    });

    it('still places BCE forms at the same negative year as before', () => {
      // "3000 BCE" maps to year -2999 under the BCE convention (BCE 1 = year 0).
      expect(parseEventDate('3000 BCE', { timezone: 'utc' }).start?.year).toBe(-2999);
      expect(parseEventDate('44 BC', { timezone: 'utc' }).start?.year).toBe(-43);
      expect(parseEventDate('44 BC', { timezone: 'utc' }).originalYear).toBe(44);
    });

    it('does not let a negative date be read as a positive year', () => {
      expect(parseEventDate('-3000-01-01', { timezone: 'utc' }).start?.year).not.toBe(3000);
      expect(parseEventDate('-0044-03-15', { timezone: 'utc' }).start?.year).not.toBe(44);
    });
  });

  describe('positive year ranges are unaffected by negative-year handling', () => {
    it('parses a zero-padded positive range', () => {
      const r = parseEventDate('0342 to 0367', { timezone: 'utc' });
      expect(r.start?.year).toBe(342);
      expect(r.end?.year).toBe(367);
      expect(r.isBCE).toBeUndefined();
    });

    it('parses a positive ISO date unchanged', () => {
      const r = parseEventDate('0342-03-01', { timezone: 'utc' });
      expect(r.start?.year).toBe(342);
      expect(r.start?.month).toBe(3);
      expect(r.start?.day).toBe(1);
    });
  });

  describe('BCE date display', () => {
    it('displays BCE year correctly', () => {
      const r = parseEventDate('500 BCE');
      const display = toDisplay(r.start, undefined, r.isBCE, r.originalYear);
      expect(display).toBe('500 BCE');
    });

    it('displays BCE with month correctly', () => {
      const r = parseEventDate('March 500 BCE');
      const display = toDisplay(r.start, undefined, r.isBCE, r.originalYear);
      expect(display).toBe('March 500 BCE');
    });

    it('displays BCE with month and day correctly', () => {
      const r = parseEventDate('March 15, 500 BCE');
      const display = toDisplay(r.start, undefined, r.isBCE, r.originalYear);
      expect(display).toBe('March 15, 500 BCE');
    });

    it('falls back to standard display for CE dates', () => {
      const r = parseEventDate('2024-03-02');
      const display = toDisplay(r.start);
      expect(display).toBeDefined();
      expect(display).not.toContain('BCE');
    });
  });

  describe('BCE timeline integration', () => {
    it('provides valid milliseconds for BCE dates', () => {
      const r = parseEventDate('500 BCE');
      const millis = toMillis(r.start);
      expect(typeof millis).toBe('number');
      expect(millis).toBeLessThan(0); // BCE dates should be negative timestamps
    });

    it('BCE dates sort before CE dates', () => {
      const bceDate = parseEventDate('100 BCE');
      const ceDate = parseEventDate('100 CE');



      const bceMillis = toMillis(bceDate.start);
      const ceMillis = toMillis(ceDate.start);
      if (ceMillis === undefined) throw new Error('ceMillis is undefined');

      expect(bceMillis).toBeLessThan(ceMillis);
    });
  });

  describe('numeric BCE dates (issue #150)', () => {
    const yearOnly = parseEventDate('335 BCE');

    it.each(['-335-01-02', '-0335-01-02', '335-01-02 BCE', '0335-01-02 BC'])(
      '%s is 2 January 335 BCE, the same year as "335 BCE"',
      (input) => {
        const r = parseEventDate(input);
        expect(r.error).toBeUndefined();
        expect(r.isBCE).toBe(true);
        expect(r.originalYear).toBe(335);
        expect(r.precision).toBe('day');
        expect(r.start!.year).toBe(yearOnly.start!.year);
        expect(r.start!.month).toBe(1);
        expect(r.start!.day).toBe(2);
        expect(toDisplay(r.start, 'en', r.isBCE, r.originalYear)).toBe('January 2, 335 BCE');
      }
    );

    it('infers year and month precision', () => {
      expect(parseEventDate('-335').precision).toBe('year');
      expect(parseEventDate('-335').originalYear).toBe(335);
      expect(parseEventDate('-335-03').precision).toBe('month');
    });

    it('keeps six-digit expanded ISO years astronomical', () => {
      const r = parseEventDate('-000335-01-02');
      expect(r.start!.year).toBe(-335);
    });

    it('parses BCE ranges on both ends', () => {
      const r = parseEventDate('-335-01-02 to -330-06-01');
      expect(r.start!.year).toBe(1 - 335);
      expect(r.end!.year).toBe(1 - 330);
    });

    it('reads back the six-digit form the timeline writes on drag', () => {
      const r = parseEventDate('-000334-01-02');
      expect(r.originalYear).toBe(335);
      expect(r.start!.year).toBe(parseEventDate('335 BCE').start!.year);
    });
  });
});

describe('BCE and negative years with a time of day', () => {
  it.each(['-44-03-15 10:00', '-0044-03-15 10:00', '-000043-03-15 10:00', '-0044-03-15T10:00'])('keeps the sign, month and day of "%s" (44 BCE)', text => {
    const r = parseEventDate(text, { timezone: 'utc' });
    expect(r.error).toBeUndefined();
    expect(r.start?.year).toBe(-43);
    expect(r.originalYear).toBe(44);
    expect(r.start?.month).toBe(3);
    expect(r.start?.day).toBe(15);
    expect(r.start?.hour).toBe(10);
    expect(r.start?.minute).toBe(0);
    expect(r.precision).toBe('time');
    expect(r.isBCE).toBe(true);
  });

  it('reads seconds on a negative ISO time', () => {
    const r = parseEventDate('-000043-01-01 10:30:15', { timezone: 'utc' });
    expect(r.start?.toMillis()).toBe(Date.UTC(-43, 0, 1, 10, 30, 15));
  });

  it('a midnight negative ISO date is unchanged', () => {
    const r = parseEventDate('-0044-03-15', { timezone: 'utc' });
    expect(r.start?.toMillis()).toBe(Date.UTC(-43, 2, 15));
    expect(r.precision).toBe('day');
  });

  it('"44 BCE 10:00" is Jan 1 of that year at 10:00, like "44 BCE" is Jan 1', () => {
    const r = parseEventDate('44 BCE 10:00', { timezone: 'utc' });
    expect(r.error).toBeUndefined();
    expect(r.start?.toMillis()).toBe(Date.UTC(-43, 0, 1, 10, 0));
    expect(r.isBCE).toBe(true);
    expect(r.originalYear).toBe(44);
    expect(parseEventDate('44 BCE', { timezone: 'utc' }).start?.toMillis()).toBe(Date.UTC(-43, 0, 1));
  });
});

describe('frontmatterDateText', () => {
  it('turns a bare year that YAML read as a number back into text', () => {
    expect(frontmatterDateText(2941)).toBe('2941');
    expect(frontmatterDateText(342)).toBe('342');
  });

  it('leaves strings and missing values alone', () => {
    expect(frontmatterDateText('3018-09-22')).toBe('3018-09-22');
    expect(frontmatterDateText(undefined)).toBeUndefined();
    expect(frontmatterDateText(Number.NaN)).toBeNaN();
  });
});
