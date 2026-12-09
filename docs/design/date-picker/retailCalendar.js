// Pure retail (4-5-4 / 4-4-5 / 5-4-4) calendar engine. No dependencies. Dates in/out are 'YYYY-MM-DD'.
// Internally dates are integer UTC epoch-days, so DST can never shift a day.
/** @typedef {'4-5-4'|'4-4-5'|'5-4-4'} Pattern */
/** @typedef {{pattern?:Pattern, fiscalStartMonth?:number, customStart?:Record<number,string>}} Options */

export const PATTERNS = { '4-5-4': [4, 5, 4], '4-4-5': [4, 4, 5], '5-4-4': [5, 4, 4] };
const DAY = 86400000;
const pad = n => String(n).padStart(2, '0');
const p = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY; };
const t = n => new Date(n * DAY).toISOString().slice(0, 10);
const dow = n => (((n + 4) % 7) + 7) % 7; // 0 = Sunday
const monthName = i => new Date(Date.UTC(2000, i, 1)).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });

export const parseISO = p;
export const toISO = t;
export const addDays = (iso, n) => t(p(iso) + n);
export const dayOfWeek = iso => dow(p(iso));

/** First day of fiscal year `fy`: custom override, else the Sunday closest to the 1st of fiscalStartMonth (default Feb = NRF). */
function fyStart(fy, o = {}) {
  if (o.customStart && o.customStart[fy]) return p(o.customStart[fy]);
  const first = p(`${fy}-${pad(o.fiscalStartMonth ?? 2)}-01`);
  const d = dow(first);
  return first + (d <= 3 ? -d : 7 - d);
}

export function getFiscalYear(fy, o = {}) {
  const pattern = o.pattern ?? '4-5-4';
  if (!PATTERNS[pattern]) throw new Error('Unknown pattern ' + pattern);
  const start = fyStart(fy, o), next = fyStart(fy + 1, o);
  const weeks = (next - start) / 7;
  if (!Number.isInteger(weeks) || weeks < 52 || weeks > 53) throw new Error(`FY${fy} must be 52 or 53 weeks (got ${weeks})`);
  const startMonth = (o.fiscalStartMonth ?? 2) - 1;
  const quarters = [], months = [];
  let wk = 1;
  for (let q = 0; q < 4; q++) {
    const qm = [];
    for (let i = 0; i < 3; i++) {
      let w = PATTERNS[pattern][i];
      if (q === 3 && i === 2) w += weeks - 52; // week 53 joins final period of Q4
      const ms = start + (wk - 1) * 7;
      const m = { index: q * 3 + i, name: monthName((startMonth + q * 3 + i) % 12), weeks: w, quarter: q + 1,
        firstWeek: wk, lastWeek: wk + w - 1, start: t(ms), end: t(ms + w * 7 - 1) };
      wk += w; qm.push(m); months.push(m);
    }
    quarters.push({ quarter: q + 1, firstWeek: qm[0].firstWeek, lastWeek: qm[2].lastWeek, start: qm[0].start, end: qm[2].end, months: qm });
  }
  return { fiscalYear: fy, pattern, start: t(start), end: t(next - 1), weeks, is53: weeks === 53, quarters, months };
}

export function getFiscalYearForDate(iso, o = {}) {
  const d = p(iso);
  let fy = Number(iso.slice(0, 4));
  if (d < fyStart(fy, o)) fy--; else if (d >= fyStart(fy + 1, o)) fy++;
  return fy;
}

export const getWeekRange = (Y, n) => { const s = p(Y.start) + (n - 1) * 7; return { start: t(s), end: t(s + 6) }; };

/** Describe a Gregorian range in retail terms (uses the fiscal year of startDate; weeks clipped to that year). */
export function describeRange(startDate, endDate, o = {}) {
  const fy = getFiscalYearForDate(startDate, o), Y = getFiscalYear(fy, o), s0 = p(Y.start);
  const ws = Math.floor((p(startDate) - s0) / 7) + 1;
  const we = Math.min(Y.weeks, Math.floor((p(endDate) - s0) / 7) + 1);
  const retailWeeks = Array.from({ length: we - ws + 1 }, (_, i) => ws + i);
  const ms = Y.months.filter(m => m.firstWeek <= we && m.lastWeek >= ws);
  const qs = [...new Set(ms.map(m => m.quarter))];
  const m0 = ms[0];
  return {
    fiscalYear: fy, is53WeekYear: Y.is53, retailWeeks,
    quarter: qs.length === 1 ? qs[0] : { from: qs[0], to: qs[qs.length - 1] },
    retailMonth: { name: m0.name, weeks: m0.weeks },
    retailMonths: ms.map(m => ({ name: m.name, weeks: m.weeks })),
  };
}

/** Map a range to the same retail weeks (same weekday offsets) of the prior fiscal year.
 *  Week numbers align 1:1, so a 53-week prior year's W53 is simply excluded, and a current W53 (no
 *  counterpart in a 52-week prior year) is compared with prior W52 and flagged `restated`. */
export function getYoYComparisonRange(startDate, endDate, o = {}) {
  const fy = getFiscalYearForDate(startDate, o), Y = getFiscalYear(fy, o), P = getFiscalYear(fy - 1, o);
  const d = describeRange(startDate, endDate, o), s0 = p(Y.start);
  const ws = d.retailWeeks[0], we = d.retailWeeks[d.retailWeeks.length - 1];
  const offset = p(startDate) - (s0 + (ws - 1) * 7);
  const pws = Math.min(ws, P.weeks), pwe = Math.min(we, P.weeks);
  const cs = p(P.start) + (pws - 1) * 7 + offset;
  const ce = Math.min(cs + (p(endDate) - p(startDate)), p(P.end));
  return {
    startDate: t(cs), endDate: t(ce), fiscalYear: fy - 1,
    retailWeeks: Array.from({ length: pwe - pws + 1 }, (_, i) => pws + i),
    restated: we > P.weeks, priorIs53WeekYear: P.is53,
  };
}

/** onChange payload. */
export function buildPayload(startDate, endDate, o = {}, { yoy = false } = {}) {
  const d = describeRange(startDate, endDate, o);
  const out = { startDate, endDate, pattern: o.pattern ?? '4-5-4', fiscalYear: d.fiscalYear, quarter: d.quarter,
    retailMonth: d.retailMonth, retailWeeks: d.retailWeeks, is53WeekYear: d.is53WeekYear };
  if (yoy) out.compareRange = getYoYComparisonRange(startDate, endDate, o);
  return out;
}
