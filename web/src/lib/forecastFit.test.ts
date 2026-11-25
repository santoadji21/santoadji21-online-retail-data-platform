import { describe, expect, it } from 'vitest'
import type { YearForecast } from '../gql/analytics'
import { fitSummary } from './forecastFit'

const P = (retailWeek: number, actual: string | null, projected: string | null = null): YearForecast['points'][number] => ({ retailWeek, weekStart: `2011-0${retailWeek}-01`, actual, projected, low: null, high: null })

describe('fitSummary', () => {
  const basis = new Map([[1, '100.00'], [2, '200.00'], [3, '0.00'], [4, '100.00']])
  it('model = basis x laju; selisih % bertanda; hitung di atas/di bawah dan MAPE', () => {
    const s = fitSummary([P(1, '110.00'), P(2, '180.00')], basis, 1)
    expect(s.rows.map((r) => r.model)).toEqual([100, 200])
    expect(s.rows[0].errPct).toBeCloseTo(10)
    expect(s.rows[1].errPct).toBeCloseTo(-10)
    expect(s.above).toBe(1)
    expect(s.below).toBe(1)
    expect(s.mape).toBeCloseTo(10)
  })
  it('melewati minggu parsial, minggu tanpa basis/penjualan, dan minggu masa depan', () => {
    const s = fitSummary([P(1, '110.00'), P(2, '50.00', '210.00'), P(3, '10.00'), P(4, '0.00'), P(5, '9.00'), P(6, null, '5.00')], basis, 1.1)
    expect(s.rows.map((r) => r.week)).toEqual([1])
  })
  it('tanpa baris -> mape null', () => {
    expect(fitSummary([], basis, 1).mape).toBeNull()
  })
})
