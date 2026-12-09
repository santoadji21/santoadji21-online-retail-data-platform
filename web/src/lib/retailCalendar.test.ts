import { describe, expect, it } from 'vitest';
import * as R from './retailCalendar';

const mon = (fy: number, name: string, o?: R.CalendarOptions) =>
  R.getFiscalYear(fy, o).months.find((m) => m.name === name)!;
const span = (m: R.RetailMonth) => [m.weeks, m.start, m.end];

// Port 1:1 dari retailCalendar.tests.js (desain pemilik).
const designTests: [string, () => void][] = [
  ['FY2026 bounds (52 wks)', () => { const Y = R.getFiscalYear(2026); expect([Y.start, Y.end, Y.weeks, Y.is53]).toEqual(['2026-02-01', '2027-01-30', 52, false]); }],
  ['FY2026 Feb', () => expect(span(mon(2026, 'February'))).toEqual([4, '2026-02-01', '2026-02-28'])],
  ['FY2026 Mar', () => expect(span(mon(2026, 'March'))).toEqual([5, '2026-03-01', '2026-04-04'])],
  ['FY2026 Dec', () => expect(span(mon(2026, 'December'))).toEqual([5, '2026-11-29', '2027-01-02'])],
  ['FY2027 bounds (52 wks)', () => { const Y = R.getFiscalYear(2027); expect([Y.start, Y.end, Y.weeks]).toEqual(['2027-01-31', '2028-01-29', 52]); }],
  ['FY2027 Feb', () => expect(span(mon(2027, 'February'))).toEqual([4, '2027-01-31', '2027-02-27'])],
  ['FY2027 Mar', () => expect(span(mon(2027, 'March'))).toEqual([5, '2027-02-28', '2027-04-03'])],
  ['FY2028 has 53 weeks', () => { const Y = R.getFiscalYear(2028); expect([Y.start, Y.end, Y.weeks, Y.is53]).toEqual(['2028-01-30', '2029-02-03', 53, true]); }],
  ['FY2023 has 53 weeks (NRF)', () => expect(R.getFiscalYear(2023).is53).toBe(true)],
  ['W53 appended to final month of Q4', () => { const m = R.getFiscalYear(2028).months[11]; expect([m.name, m.weeks, m.lastWeek, m.end]).toEqual(['January', 5, 53, '2029-02-03']); }],
  ['53-week years are 5–6 years apart', () => {
    const y: number[] = [];
    for (let f = 2010; f <= 2045; f++) if (R.getFiscalYear(f).is53) y.push(f);
    for (let i = 1; i < y.length; i++) { const g = y[i] - y[i - 1]; if (g < 5 || g > 6) throw new Error('gap ' + g + ' ' + y); }
  }],
  ['4-4-5 month lengths', () => expect(R.getFiscalYear(2026, { pattern: '4-4-5' }).months.slice(0, 6).map((m) => m.weeks)).toEqual([4, 4, 5, 4, 4, 5])],
  ['5-4-4 month lengths', () => expect(R.getFiscalYear(2026, { pattern: '5-4-4' }).months.slice(0, 6).map((m) => m.weeks)).toEqual([5, 4, 4, 5, 4, 4])],
  ['every quarter = 13 weeks (52-wk years), all patterns', () => {
    for (const pattern of Object.keys(R.PATTERNS) as R.Pattern[])
      for (const q of R.getFiscalYear(2026, { pattern }).quarters) expect(q.lastWeek - q.firstWeek + 1, pattern).toBe(13);
  }],
  ['53-wk Q4 = 14 weeks', () => expect(R.getFiscalYear(2028).quarters[3].lastWeek - R.getFiscalYear(2028).quarters[3].firstWeek + 1).toBe(14)],
  ['weeks Sun–Sat; years contiguous 2015–2040', () => {
    for (let f = 2015; f < 2040; f++) {
      const Y = R.getFiscalYear(f), N = R.getFiscalYear(f + 1);
      expect(R.dayOfWeek(Y.start), 'start Sunday').toBe(0);
      expect(R.dayOfWeek(Y.end), 'end Saturday').toBe(6);
      expect(R.addDays(Y.end, 1), 'contiguous').toBe(N.start);
      for (const m of Y.months) { expect(R.dayOfWeek(m.start)).toBe(0); expect(R.dayOfWeek(m.end)).toBe(6); }
    }
  }],
  ['getFiscalYearForDate boundaries', () => { expect(R.getFiscalYearForDate('2027-01-30')).toBe(2026); expect(R.getFiscalYearForDate('2027-01-31')).toBe(2027); expect(R.getFiscalYearForDate('2026-02-01')).toBe(2026); }],
  ['fiscalStartMonth override (July)', () => { const Y = R.getFiscalYear(2026, { fiscalStartMonth: 7 }); expect([Y.start, R.dayOfWeek(Y.start), Y.months[0].name]).toEqual(['2026-06-28', 0, 'July']); }],
  ['customStart override', () => expect(R.getFiscalYear(2026, { customStart: { 2026: '2026-02-01', 2027: '2027-01-31' } }).end).toBe('2027-01-30')],
  ['describeRange Mar 2026', () => { const d = R.describeRange('2026-03-01', '2026-04-04'); expect([d.retailWeeks, d.quarter, d.retailMonth]).toEqual([[5, 6, 7, 8, 9], 1, { name: 'March', weeks: 5 }]); }],
  ['describeRange multi-quarter', () => expect(R.describeRange('2026-04-05', '2026-08-02').quarter).toEqual({ from: 1, to: 3 })],
  ['YoY FY2026 W5–W9 → FY2025 W5–W9', () => { const c = R.getYoYComparisonRange('2026-03-01', '2026-04-04'); expect([c.startDate, c.endDate, c.fiscalYear, c.retailWeeks, c.restated]).toEqual(['2025-03-02', '2025-04-05', 2025, [5, 6, 7, 8, 9], false]); }],
  ['YoY partial week keeps weekday', () => { const c = R.getYoYComparisonRange('2026-03-04', '2026-03-06'); expect([c.startDate, c.endDate]).toEqual(['2025-03-05', '2025-03-07']); expect(R.dayOfWeek(c.startDate)).toBe(3); }],
  ['YoY FY2029 W1 vs 53-wk FY2028 W1 aligns', () => { const c = R.getYoYComparisonRange('2029-02-04', '2029-02-10'); expect([c.startDate, c.endDate, c.fiscalYear, c.priorIs53WeekYear]).toEqual(['2028-01-30', '2028-02-05', 2028, true]); }],
  ['YoY FY2029 full year vs 53-wk FY2028 drops W53', () => { const c = R.getYoYComparisonRange('2029-02-04', '2030-02-02'); expect([c.retailWeeks.length, c.endDate]).toEqual([52, '2029-01-27']); }],
  ['YoY FY2028 W53 (no counterpart) → FY2027 W52, restated', () => { const c = R.getYoYComparisonRange('2029-01-28', '2029-02-03'); expect([c.startDate, c.endDate, c.retailWeeks, c.restated]).toEqual(['2028-01-23', '2028-01-29', [52], true]); }],
  ['YoY full 53-wk FY2028 vs FY2027 aligns', () => { const c = R.getYoYComparisonRange('2028-01-30', '2029-02-03'); expect([c.startDate, c.endDate, c.retailWeeks.length]).toEqual(['2027-01-31', '2028-01-29', 52]); }],
  ['buildPayload shape', () => { const x = R.buildPayload('2026-03-01', '2026-04-04', { pattern: '4-5-4' }, { yoy: true }); expect(Object.keys(x)).toEqual(['startDate', 'endDate', 'pattern', 'fiscalYear', 'quarter', 'retailMonth', 'retailWeeks', 'is53WeekYear', 'compareRange']); }],
];

describe('retailCalendar (port desain)', () => {
  it.each(designTests)('%s', (_name, fn) => fn());
});

// [retail_year, retail_period, start, end, weeks] dari marts.dim_retail_calendar
// (min/max date_key, max retail_weeks_in_period). Dim berakhir 2012-01-28, jadi FY2012 tidak ada di dim.
type Row = [number, number, string, string, number];
const DIM: Row[] = [
  [2009, 1, '2009-02-01', '2009-02-28', 4], [2009, 2, '2009-03-01', '2009-04-04', 5],
  [2009, 3, '2009-04-05', '2009-05-02', 4], [2009, 4, '2009-05-03', '2009-05-30', 4],
  [2009, 5, '2009-05-31', '2009-07-04', 5], [2009, 6, '2009-07-05', '2009-08-01', 4],
  [2009, 7, '2009-08-02', '2009-08-29', 4], [2009, 8, '2009-08-30', '2009-10-03', 5],
  [2009, 9, '2009-10-04', '2009-10-31', 4], [2009, 10, '2009-11-01', '2009-11-28', 4],
  [2009, 11, '2009-11-29', '2010-01-02', 5], [2009, 12, '2010-01-03', '2010-01-30', 4],
  [2010, 1, '2010-01-31', '2010-02-27', 4], [2010, 2, '2010-02-28', '2010-04-03', 5],
  [2010, 3, '2010-04-04', '2010-05-01', 4], [2010, 4, '2010-05-02', '2010-05-29', 4],
  [2010, 5, '2010-05-30', '2010-07-03', 5], [2010, 6, '2010-07-04', '2010-07-31', 4],
  [2010, 7, '2010-08-01', '2010-08-28', 4], [2010, 8, '2010-08-29', '2010-10-02', 5],
  [2010, 9, '2010-10-03', '2010-10-30', 4], [2010, 10, '2010-10-31', '2010-11-27', 4],
  [2010, 11, '2010-11-28', '2011-01-01', 5], [2010, 12, '2011-01-02', '2011-01-29', 4],
  [2011, 1, '2011-01-30', '2011-02-26', 4], [2011, 2, '2011-02-27', '2011-04-02', 5],
  [2011, 3, '2011-04-03', '2011-04-30', 4], [2011, 4, '2011-05-01', '2011-05-28', 4],
  [2011, 5, '2011-05-29', '2011-07-02', 5], [2011, 6, '2011-07-03', '2011-07-30', 4],
  [2011, 7, '2011-07-31', '2011-08-27', 4], [2011, 8, '2011-08-28', '2011-10-01', 5],
  [2011, 9, '2011-10-02', '2011-10-29', 4], [2011, 10, '2011-10-30', '2011-11-26', 4],
  [2011, 11, '2011-11-27', '2011-12-31', 5], [2011, 12, '2012-01-01', '2012-01-28', 4],
];

describe('lintas-cek dengan marts.dim_retail_calendar (4-5-4, awal fiskal Februari)', () => {
  for (const fy of [2009, 2010, 2011]) {
    it(`FY${fy}: 12 periode sama dengan dim`, () => {
      const got = R.getFiscalYear(fy).months.map((m): Row => [fy, m.index + 1, m.start, m.end, m.weeks]);
      expect(got).toEqual(DIM.filter((r) => r[0] === fy));
    });
  }

  it('FY2012 (53 minggu, tidak ada di dim): periode 12 membentang 5 minggu', () => {
    const Y = R.getFiscalYear(2012);
    expect(Y.months).toHaveLength(12);
    expect(Y.months[11]).toMatchObject({ weeks: 5, start: '2012-12-30', end: '2013-02-02' });
    expect(Y.months.reduce((s, m) => s + m.weeks, 0)).toBe(53);
  });

  it('batas tahun', () => {
    const b = (fy: number) => { const Y = R.getFiscalYear(fy); return [Y.start, Y.end, Y.weeks]; };
    expect(b(2009)).toEqual(['2009-02-01', '2010-01-30', 52]);
    expect(b(2010)).toEqual(['2010-01-31', '2011-01-29', 52]);
    expect(b(2011)).toEqual(['2011-01-30', '2012-01-28', 52]);
    expect(b(2012)).toEqual(['2012-01-29', '2013-02-02', 53]);
  });
});

describe('fiscalYearsOverlapping dan monthIndexFor', () => {
  it('rentang data kita menyentuh FY2009..FY2011', () => {
    expect(R.fiscalYearsOverlapping('2009-12-01', '2011-12-09')).toEqual([2009, 2010, 2011]);
  });
  it('rentang pada batas tahun', () => {
    expect(R.fiscalYearsOverlapping('2010-01-30', '2010-01-31')).toEqual([2009, 2010]);
    expect(R.fiscalYearsOverlapping('2010-03-01', '2010-03-02')).toEqual([2010]);
  });
  it('monthIndexFor = fy*12 + index bulan retail', () => {
    expect(R.monthIndexFor('2009-12-01')).toBe(2009 * 12 + 10);
    expect(R.monthIndexFor('2011-12-09')).toBe(2011 * 12 + 10);
    expect(R.monthIndexFor('2010-01-31')).toBe(2010 * 12);
  });
});

describe('tahun < 100', () => {
  it('ditolak dengan RangeError jelas (Date.UTC akan memetakan 0-99 ke 19xx secara diam-diam)', () => {
    expect(() => R.monthIndexFor('0050-06-01')).toThrow(RangeError);
    expect(() => R.monthIndexFor('0050-06-01')).toThrow(/tahun harus >= 100/);
    expect(() => R.getFiscalYearForDate('0099-12-31')).toThrow(RangeError);
  });
});

describe('ketahanan', () => {
  it('pola tak dikenal melempar error', () => {
    expect(() => R.getFiscalYear(2026, { pattern: '3-3-3' as R.Pattern })).toThrow('Unknown pattern');
  });
  it('string ISO tidak valid: perilaku engine saat ini (tidak melempar, hasil NaN)', () => {
    expect(R.parseISO('bukan-tanggal')).toBeNaN();
    expect(() => R.toISO(NaN)).toThrow(RangeError);
    expect(() => R.addDays('bukan-tanggal', 1)).toThrow(RangeError);
    expect(R.getFiscalYearForDate('bukan-tanggal')).toBeNaN();
  });
});

describe('kalender Gregorian (tanpa pola)', () => {
  it('panjang bulan dan tahun kabisat 2012', () => {
    expect(R.daysInMonth(2010, 0)).toBe(31);
    expect(R.daysInMonth(2010, 1)).toBe(28);
    expect(R.daysInMonth(2010, 3)).toBe(30);
    expect(R.daysInMonth(2012, 1)).toBe(29);
    expect(R.gregorianMonth(2012, 1).end).toBe('2012-02-29');
    expect(R.isLeapYear(2012)).toBe(true);
    expect(R.isLeapYear(1900)).toBe(false);
    expect(R.isLeapYear(2000)).toBe(true);
    expect(() => R.daysInMonth(50, 0)).toThrow(RangeError);
  });

  it('batas tahun dan jumlah hari', () => {
    const y = R.gregorianYear(2011);
    expect([y.start, y.end, y.days, y.isLeap]).toEqual(['2011-01-01', '2011-12-31', 365, false]);
    const l = R.gregorianYear(2012);
    expect([l.end, l.days, l.isLeap]).toEqual(['2012-12-31', 366, true]);
    expect(l.months.reduce((a, m) => a + m.days, 0)).toBe(366);
    expect(l.quarters.map((q) => q.days)).toEqual([91, 91, 92, 92]);
    expect(l.quarters[1].start).toBe('2012-04-01');
    expect(l.quarters[3].end).toBe('2012-12-31');
  });

  it('indeks bulan = tahun * 12 + bulan0 dan bolak-balik', () => {
    expect(R.gregorianMonthIndexFor('2010-03-15')).toBe(2010 * 12 + 2);
    const m = R.gregorianMonthAt(2010 * 12 + 2);
    expect([m.start, m.end, m.days]).toEqual(['2010-03-01', '2010-03-31', 31]);
    expect(R.gregorianMonthAt(2011 * 12 + 11).end).toBe('2011-12-31');
  });

  it('tahun kalender yang beririsan dengan data', () => {
    expect(R.calendarYearsOverlapping('2009-12-01', '2011-12-09')).toEqual([2009, 2010, 2011]);
    expect(R.calendarYearsOverlapping('2010-05-01', '2010-05-02')).toEqual([2010]);
  });

  it('pemotongan ke batas data', () => {
    const [min, max] = ['2009-12-01', '2011-12-09'];
    expect(R.clipToBounds('2009-01-01', '2009-12-31', min, max)).toEqual({ from: '2009-12-01', to: '2009-12-31' });
    expect(R.clipToBounds('2011-01-01', '2011-12-31', min, max)).toEqual({ from: '2011-01-01', to: '2011-12-09' });
    expect(R.clipToBounds('2012-01-01', '2012-12-31', min, max)).toBeNull();
    expect(R.clipToBounds('2008-01-01', '2009-11-30', min, max)).toBeNull();
  });
});
