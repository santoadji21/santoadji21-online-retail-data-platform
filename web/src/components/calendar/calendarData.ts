import { addDays, getFiscalYear, type FiscalYear, type Pattern, type RetailMonth } from '../../lib/retailCalendar'

/** Batas data dataset (UCI Online Retail II); satu-satunya sumber untuk penanda minggu. */
export const DATA_BOUNDS = { from: '2009-12-01', to: '2011-12-09' } as const

/** Tahun retail (TR) yang menyentuh rentang data. */
export const RETAIL_YEARS = [2009, 2010, 2011] as const

export const PATTERN_OPTIONS: readonly Pattern[] = ['4-5-4', '4-4-5', '5-4-4']

export type WeekCoverage = 'full' | 'partial' | 'none'

export interface WeekRow {
  week: number
  start: string
  end: string
  coverage: WeekCoverage
}

export interface PeriodView {
  month: RetailMonth
  weeks: WeekRow[]
}

/** Liputan data satu minggu: none = seluruhnya di luar batas, partial = beririsan sebagian, full = seluruhnya di dalam. */
export function weekCoverage(start: string, end: string, bounds = DATA_BOUNDS): WeekCoverage {
  if (end < bounds.from || start > bounds.to) return 'none'
  return start >= bounds.from && end <= bounds.to ? 'full' : 'partial'
}

export function buildYearView(year: number, pattern: Pattern): { fy: FiscalYear; periods: PeriodView[] } {
  const fy = getFiscalYear(year, { pattern })
  const periods = fy.months.map((month) => ({
    month,
    weeks: Array.from({ length: month.weeks }, (_, i) => {
      const start = addDays(month.start, i * 7)
      const end = addDays(start, 6)
      return { week: month.firstWeek + i, start, end, coverage: weekCoverage(start, end) }
    }),
  }))
  return { fy, periods }
}
