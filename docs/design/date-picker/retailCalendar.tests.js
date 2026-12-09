import * as R from './retailCalendar.js';

const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); };
const mon = (fy, name, o) => R.getFiscalYear(fy, o).months.find(m => m.name === name);
const span = m => [m.weeks, m.start, m.end];

export const tests = [
  ['FY2026 bounds (52 wks)', () => { const Y = R.getFiscalYear(2026); eq([Y.start, Y.end, Y.weeks, Y.is53], ['2026-02-01', '2027-01-30', 52, false]); }],
  ['FY2026 Feb', () => eq(span(mon(2026, 'February')), [4, '2026-02-01', '2026-02-28'])],
  ['FY2026 Mar', () => eq(span(mon(2026, 'March')), [5, '2026-03-01', '2026-04-04'])],
  ['FY2026 Dec', () => eq(span(mon(2026, 'December')), [5, '2026-11-29', '2027-01-02'])],
  ['FY2027 bounds (52 wks)', () => { const Y = R.getFiscalYear(2027); eq([Y.start, Y.end, Y.weeks], ['2027-01-31', '2028-01-29', 52]); }],
  ['FY2027 Feb', () => eq(span(mon(2027, 'February')), [4, '2027-01-31', '2027-02-27'])],
  ['FY2027 Mar', () => eq(span(mon(2027, 'March')), [5, '2027-02-28', '2027-04-03'])],
  ['FY2028 has 53 weeks', () => { const Y = R.getFiscalYear(2028); eq([Y.start, Y.end, Y.weeks, Y.is53], ['2028-01-30', '2029-02-03', 53, true]); }],
  ['FY2023 has 53 weeks (NRF)', () => eq(R.getFiscalYear(2023).is53, true)],
  ['W53 appended to final month of Q4', () => { const m = R.getFiscalYear(2028).months[11]; eq([m.name, m.weeks, m.lastWeek, m.end], ['January', 5, 53, '2029-02-03']); }],
  ['53-week years are 5–6 years apart', () => { const y = []; for (let f = 2010; f <= 2045; f++) if (R.getFiscalYear(f).is53) y.push(f); for (let i = 1; i < y.length; i++) { const g = y[i] - y[i - 1]; if (g < 5 || g > 6) throw new Error('gap ' + g + ' ' + y); } }],
  ['4-4-5 month lengths', () => eq(R.getFiscalYear(2026, { pattern: '4-4-5' }).months.slice(0, 6).map(m => m.weeks), [4, 4, 5, 4, 4, 5])],
  ['5-4-4 month lengths', () => eq(R.getFiscalYear(2026, { pattern: '5-4-4' }).months.slice(0, 6).map(m => m.weeks), [5, 4, 4, 5, 4, 4])],
  ['every quarter = 13 weeks (52-wk years), all patterns', () => { for (const pattern of Object.keys(R.PATTERNS)) for (const q of R.getFiscalYear(2026, { pattern }).quarters) eq(q.lastWeek - q.firstWeek + 1, 13, pattern); }],
  ['53-wk Q4 = 14 weeks', () => eq(R.getFiscalYear(2028).quarters[3].lastWeek - R.getFiscalYear(2028).quarters[3].firstWeek + 1, 14)],
  ['weeks Sun–Sat; years contiguous 2015–2040', () => {
    for (let f = 2015; f < 2040; f++) {
      const Y = R.getFiscalYear(f), N = R.getFiscalYear(f + 1);
      eq(R.dayOfWeek(Y.start), 0, 'start Sunday'); eq(R.dayOfWeek(Y.end), 6, 'end Saturday');
      eq(R.addDays(Y.end, 1), N.start, 'contiguous');
      for (const m of Y.months) { eq(R.dayOfWeek(m.start), 0); eq(R.dayOfWeek(m.end), 6); }
    }
  }],
  ['getFiscalYearForDate boundaries', () => { eq(R.getFiscalYearForDate('2027-01-30'), 2026); eq(R.getFiscalYearForDate('2027-01-31'), 2027); eq(R.getFiscalYearForDate('2026-02-01'), 2026); }],
  ['fiscalStartMonth override (July)', () => { const Y = R.getFiscalYear(2026, { fiscalStartMonth: 7 }); eq([Y.start, R.dayOfWeek(Y.start), Y.months[0].name], ['2026-06-28', 0, 'July']); }],
  ['customStart override', () => eq(R.getFiscalYear(2026, { customStart: { 2026: '2026-02-01', 2027: '2027-01-31' } }).end, '2027-01-30')],
  ['describeRange Mar 2026', () => { const d = R.describeRange('2026-03-01', '2026-04-04'); eq([d.retailWeeks, d.quarter, d.retailMonth], [[5, 6, 7, 8, 9], 1, { name: 'March', weeks: 5 }]); }],
  ['describeRange multi-quarter', () => eq(R.describeRange('2026-04-05', '2026-08-02').quarter, { from: 1, to: 3 })],
  ['YoY FY2026 W5–W9 → FY2025 W5–W9', () => { const c = R.getYoYComparisonRange('2026-03-01', '2026-04-04'); eq([c.startDate, c.endDate, c.fiscalYear, c.retailWeeks, c.restated], ['2025-03-02', '2025-04-05', 2025, [5, 6, 7, 8, 9], false]); }],
  ['YoY partial week keeps weekday', () => { const c = R.getYoYComparisonRange('2026-03-04', '2026-03-06'); eq([c.startDate, c.endDate], ['2025-03-05', '2025-03-07']); eq(R.dayOfWeek(c.startDate), 3); }],
  ['YoY FY2029 W1 vs 53-wk FY2028 W1 aligns', () => { const c = R.getYoYComparisonRange('2029-02-04', '2029-02-10'); eq([c.startDate, c.endDate, c.fiscalYear, c.priorIs53WeekYear], ['2028-01-30', '2028-02-05', 2028, true]); }],
  ['YoY FY2029 full year vs 53-wk FY2028 drops W53', () => { const c = R.getYoYComparisonRange('2029-02-04', '2030-02-02'); eq([c.retailWeeks.length, c.endDate], [52, '2029-01-27']); }],
  ['YoY FY2028 W53 (no counterpart) → FY2027 W52, restated', () => { const c = R.getYoYComparisonRange('2029-01-28', '2029-02-03'); eq([c.startDate, c.endDate, c.retailWeeks, c.restated], ['2028-01-23', '2028-01-29', [52], true]); }],
  ['YoY full 53-wk FY2028 vs FY2027 aligns', () => { const c = R.getYoYComparisonRange('2028-01-30', '2029-02-03'); eq([c.startDate, c.endDate, c.retailWeeks.length], ['2027-01-31', '2028-01-29', 52]); }],
  ['buildPayload shape', () => { const x = R.buildPayload('2026-03-01', '2026-04-04', { pattern: '4-5-4' }, { yoy: true }); eq(Object.keys(x), ['startDate', 'endDate', 'pattern', 'fiscalYear', 'quarter', 'retailMonth', 'retailWeeks', 'is53WeekYear', 'compareRange']); }],
];
