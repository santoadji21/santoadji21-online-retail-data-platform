// Mesin kalender ritel (4-5-4 / 4-4-5 / 5-4-4), port TypeScript dari desain pemilik
// (docs/design/date-picker/retailCalendar.js). Tanpa dependensi. Tanggal masuk/keluar 'YYYY-MM-DD'.
// Secara internal tanggal adalah epoch-day UTC bulat, sehingga DST tidak menggeser hari.

export type Pattern = '4-5-4' | '4-4-5' | '5-4-4';

export interface CalendarOptions {
  pattern?: Pattern;
  fiscalStartMonth?: number;
  customStart?: Record<number, string>;
}

export interface RetailMonth {
  index: number;
  name: string;
  weeks: number;
  quarter: number;
  firstWeek: number;
  lastWeek: number;
  start: string;
  end: string;
}

export interface RetailQuarter {
  quarter: number;
  firstWeek: number;
  lastWeek: number;
  start: string;
  end: string;
  months: RetailMonth[];
}

export interface FiscalYear {
  fiscalYear: number;
  pattern: Pattern;
  start: string;
  end: string;
  weeks: number;
  is53: boolean;
  quarters: RetailQuarter[];
  months: RetailMonth[];
}

export interface RangeDescription {
  fiscalYear: number;
  is53WeekYear: boolean;
  retailWeeks: number[];
  quarter: number | { from: number; to: number };
  retailMonth: { name: string; weeks: number };
  retailMonths: { name: string; weeks: number }[];
}

export interface CompareRange {
  startDate: string;
  endDate: string;
  fiscalYear: number;
  retailWeeks: number[];
  restated: boolean;
  priorIs53WeekYear: boolean;
}

export interface Payload {
  startDate: string;
  endDate: string;
  pattern: Pattern;
  fiscalYear: number;
  quarter: number | { from: number; to: number };
  retailMonth: { name: string; weeks: number };
  retailWeeks: number[];
  is53WeekYear: boolean;
  compareRange?: CompareRange;
}

export const PATTERNS: Record<Pattern, [number, number, number]> = {
  '4-5-4': [4, 5, 4],
  '4-4-5': [4, 4, 5],
  '5-4-4': [5, 4, 4],
};

const DAY = 86400000;
const pad = (n: number): string => String(n).padStart(2, '0');
const p = (s: string): number => {
  const [y, m, d] = s.split('-').map(Number);
  // Date.UTC memetakan tahun 0-99 ke 1900-1999 secara diam-diam: tolak, jangan hitung salah.
  if (y < 100) throw new RangeError(`Tanggal tidak didukung (tahun harus >= 100): ${s}`);
  return Date.UTC(y, m - 1, d) / DAY;
};
const t = (n: number): string => new Date(n * DAY).toISOString().slice(0, 10);
const dow = (n: number): number => (((n + 4) % 7) + 7) % 7; // 0 = Minggu
const monthName = (i: number): string =>
  new Date(Date.UTC(2000, i, 1)).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });

export const parseISO = p;
export const toISO = t;
export const addDays = (iso: string, n: number): string => t(p(iso) + n);
export const dayOfWeek = (iso: string): number => dow(p(iso));

/** Hari pertama tahun fiskal `fy`: override customStart, atau Minggu terdekat ke tanggal 1 fiscalStartMonth (default Feb = NRF). */
function fyStart(fy: number, o: CalendarOptions = {}): number {
  if (o.customStart && o.customStart[fy]) return p(o.customStart[fy]);
  const first = p(`${fy}-${pad(o.fiscalStartMonth ?? 2)}-01`);
  const d = dow(first);
  return first + (d <= 3 ? -d : 7 - d);
}

export function getFiscalYear(fy: number, o: CalendarOptions = {}): FiscalYear {
  const pattern = o.pattern ?? '4-5-4';
  if (!PATTERNS[pattern]) throw new Error('Unknown pattern ' + pattern);
  const start = fyStart(fy, o);
  const next = fyStart(fy + 1, o);
  const weeks = (next - start) / 7;
  if (!Number.isInteger(weeks) || weeks < 52 || weeks > 53)
    throw new Error(`FY${fy} must be 52 or 53 weeks (got ${weeks})`);
  const startMonth = (o.fiscalStartMonth ?? 2) - 1;
  const quarters: RetailQuarter[] = [];
  const months: RetailMonth[] = [];
  let wk = 1;
  for (let q = 0; q < 4; q++) {
    const qm: RetailMonth[] = [];
    for (let i = 0; i < 3; i++) {
      let w = PATTERNS[pattern][i];
      if (q === 3 && i === 2) w += weeks - 52; // minggu 53 masuk periode terakhir Q4
      const ms = start + (wk - 1) * 7;
      const m: RetailMonth = {
        index: q * 3 + i,
        name: monthName((startMonth + q * 3 + i) % 12),
        weeks: w,
        quarter: q + 1,
        firstWeek: wk,
        lastWeek: wk + w - 1,
        start: t(ms),
        end: t(ms + w * 7 - 1),
      };
      wk += w;
      qm.push(m);
      months.push(m);
    }
    quarters.push({
      quarter: q + 1,
      firstWeek: qm[0].firstWeek,
      lastWeek: qm[2].lastWeek,
      start: qm[0].start,
      end: qm[2].end,
      months: qm,
    });
  }
  return { fiscalYear: fy, pattern, start: t(start), end: t(next - 1), weeks, is53: weeks === 53, quarters, months };
}

export function getFiscalYearForDate(iso: string, o: CalendarOptions = {}): number {
  const d = p(iso);
  let fy = Number(iso.slice(0, 4));
  if (d < fyStart(fy, o)) fy--;
  else if (d >= fyStart(fy + 1, o)) fy++;
  return fy;
}

export const getWeekRange = (Y: { start: string }, n: number): { start: string; end: string } => {
  const s = p(Y.start) + (n - 1) * 7;
  return { start: t(s), end: t(s + 6) };
};

/** Deskripsikan rentang Gregorian dalam istilah ritel (memakai tahun fiskal startDate; minggu dipotong ke tahun itu). */
export function describeRange(startDate: string, endDate: string, o: CalendarOptions = {}): RangeDescription {
  const fy = getFiscalYearForDate(startDate, o);
  const Y = getFiscalYear(fy, o);
  const s0 = p(Y.start);
  const ws = Math.floor((p(startDate) - s0) / 7) + 1;
  const we = Math.min(Y.weeks, Math.floor((p(endDate) - s0) / 7) + 1);
  const retailWeeks = Array.from({ length: we - ws + 1 }, (_, i) => ws + i);
  const ms = Y.months.filter((m) => m.firstWeek <= we && m.lastWeek >= ws);
  const qs = [...new Set(ms.map((m) => m.quarter))];
  const m0 = ms[0];
  return {
    fiscalYear: fy,
    is53WeekYear: Y.is53,
    retailWeeks,
    quarter: qs.length === 1 ? qs[0] : { from: qs[0], to: qs[qs.length - 1] },
    retailMonth: { name: m0.name, weeks: m0.weeks },
    retailMonths: ms.map((m) => ({ name: m.name, weeks: m.weeks })),
  };
}

/** Petakan rentang ke minggu ritel yang sama (offset hari sama) di tahun fiskal sebelumnya.
 *  Nomor minggu sejajar 1:1: W53 tahun sebelumnya dibuang; W53 sekarang (tanpa pasangan di tahun
 *  sebelumnya yang 52 minggu) dibandingkan dengan W52 dan diberi tanda `restated`. */
export function getYoYComparisonRange(startDate: string, endDate: string, o: CalendarOptions = {}): CompareRange {
  const fy = getFiscalYearForDate(startDate, o);
  const Y = getFiscalYear(fy, o);
  const P = getFiscalYear(fy - 1, o);
  const d = describeRange(startDate, endDate, o);
  const s0 = p(Y.start);
  const ws = d.retailWeeks[0];
  const we = d.retailWeeks[d.retailWeeks.length - 1];
  const offset = p(startDate) - (s0 + (ws - 1) * 7);
  const pws = Math.min(ws, P.weeks);
  const pwe = Math.min(we, P.weeks);
  const cs = p(P.start) + (pws - 1) * 7 + offset;
  const ce = Math.min(cs + (p(endDate) - p(startDate)), p(P.end));
  return {
    startDate: t(cs),
    endDate: t(ce),
    fiscalYear: fy - 1,
    retailWeeks: Array.from({ length: pwe - pws + 1 }, (_, i) => pws + i),
    restated: we > P.weeks,
    priorIs53WeekYear: P.is53,
  };
}

/** Payload onChange. */
export function buildPayload(
  startDate: string,
  endDate: string,
  o: CalendarOptions = {},
  { yoy = false }: { yoy?: boolean } = {},
): Payload {
  const d = describeRange(startDate, endDate, o);
  const out: Payload = {
    startDate,
    endDate,
    pattern: o.pattern ?? '4-5-4',
    fiscalYear: d.fiscalYear,
    quarter: d.quarter,
    retailMonth: d.retailMonth,
    retailWeeks: d.retailWeeks,
    is53WeekYear: d.is53WeekYear,
  };
  if (yoy) out.compareRange = getYoYComparisonRange(startDate, endDate, o);
  return out;
}

/** Tahun fiskal yang [start, end]-nya beririsan dengan rentang ISO [from, to]. */
export function fiscalYearsOverlapping(from: string, to: string, o: CalendarOptions = {}): number[] {
  const out: number[] = [];
  const last = getFiscalYearForDate(to, o);
  for (let fy = getFiscalYearForDate(from, o); fy <= last; fy++) out.push(fy);
  return out;
}

/** `fy * 12 + indeks bulan` untuk bulan ritel yang memuat `iso` (padanan `locate` di desain). */
export function monthIndexFor(iso: string, o: CalendarOptions = {}): number {
  const fy = getFiscalYearForDate(iso, o);
  const d = p(iso);
  const m = getFiscalYear(fy, o).months.find((x) => d >= p(x.start) && d <= p(x.end))!;
  return fy * 12 + m.index;
}

// ---------------------------------------------------------------------------
// Kalender Gregorian ("tanpa pola"): bulan 1..akhir bulan, tahun 1 Jan..31 Des.
// Penyandian indeks bulan sama dengan mode ritel: `tahun * 12 + bulan0` (bulan0 = 0 untuk Januari),
// sehingga `Math.floor(indeks / 12)` selalu tahunnya.
// ---------------------------------------------------------------------------

export interface GregMonth {
  index: number; // 0-11 di dalam tahun
  year: number;
  days: number;
  quarter: number;
  start: string;
  end: string;
}

export interface GregQuarter {
  quarter: number;
  days: number;
  start: string;
  end: string;
  months: GregMonth[];
}

export interface GregYear {
  year: number;
  isLeap: boolean;
  days: number;
  start: string;
  end: string;
  quarters: GregQuarter[];
  months: GregMonth[];
}

export const isLeapYear = (y: number): boolean => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Jumlah hari dalam bulan `month0` (0 = Januari) tahun `y`. */
export function daysInMonth(y: number, month0: number): number {
  if (y < 100) throw new RangeError(`Tahun tidak didukung (harus >= 100): ${y}`);
  return new Date(Date.UTC(y, month0 + 1, 0)).getUTCDate();
}

export function gregorianMonth(y: number, month0: number): GregMonth {
  const days = daysInMonth(y, month0);
  return {
    index: month0,
    year: y,
    days,
    quarter: Math.floor(month0 / 3) + 1,
    start: `${y}-${pad(month0 + 1)}-01`,
    end: `${y}-${pad(month0 + 1)}-${pad(days)}`,
  };
}

export function gregorianYear(y: number): GregYear {
  const months = Array.from({ length: 12 }, (_, i) => gregorianMonth(y, i));
  const quarters: GregQuarter[] = [0, 1, 2, 3].map((q) => {
    const ms = months.slice(q * 3, q * 3 + 3);
    return { quarter: q + 1, days: ms.reduce((a, m) => a + m.days, 0), start: ms[0].start, end: ms[2].end, months: ms };
  });
  return { year: y, isLeap: isLeapYear(y), days: isLeapYear(y) ? 366 : 365, start: `${y}-01-01`, end: `${y}-12-31`, quarters, months };
}

/** Bulan Gregorian dari indeks `tahun * 12 + bulan0`. */
export const gregorianMonthAt = (ym: number): GregMonth => gregorianMonth(Math.floor(ym / 12), ym % 12);

/** Indeks `tahun * 12 + bulan0` untuk bulan kalender yang memuat `iso`. */
export function gregorianMonthIndexFor(iso: string): number {
  const [y, m] = iso.split('-').map(Number);
  if (y < 100) throw new RangeError(`Tanggal tidak didukung (tahun harus >= 100): ${iso}`);
  return y * 12 + (m - 1);
}

/** Tahun kalender yang beririsan dengan [from, to]. */
export function calendarYearsOverlapping(from: string, to: string): number[] {
  const a = Number(from.slice(0, 4));
  const b = Number(to.slice(0, 4));
  return Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);
}

/** Potong [from, to] ke batas data [min, max]; null bila tidak beririsan. */
export function clipToBounds(from: string, to: string, min: string, max: string): { from: string; to: string } | null {
  const r = { from: from < min ? min : from, to: to > max ? max : to };
  return r.from > r.to ? null : r;
}
