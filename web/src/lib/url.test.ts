import { describe, expect, it } from 'vitest'
import { DEFAULT_FILTERS, parseFilters, serializeFilters } from './url'

describe('url filters', () => {
  it('round-trip serialize lalu parse', () => {
    const s = {
      from: '2010-01-01',
      to: '2010-12-31',
      grain: 'WEEK_RETAIL' as const,
      countries: ['United Kingdom', 'EIRE'],
      compareLastYear: true,
    }
    expect(parseFilters(serializeFilters(s))).toEqual(s)
  })
  it('string kosong menghasilkan default', () => {
    expect(parseFilters('')).toEqual(DEFAULT_FILTERS)
    expect(DEFAULT_FILTERS.grain).toBe('MONTH')
  })
  it('nilai rusak jatuh ke default (tanggal tidak valid, grain tidak dikenal)', () => {
    expect(parseFilters('?from=abc&grain=NOPE')).toEqual(DEFAULT_FILTERS)
    expect(parseFilters('?from=2011-13-40&to=2011-02-30')).toEqual(DEFAULT_FILTERS)
  })
  it('grain TimeGrain yang belum diimplementasikan ditolak', () => {
    expect(parseFilters('?grain=FISCAL_YEAR').grain).toBe('MONTH')
  })
  it('format tanggal harus ISO ketat', () => {
    expect(parseFilters('?from=2010-1-1').from).toBeUndefined()
    expect(parseFilters('?from=2010/01/01').from).toBeUndefined()
  })
  it('from > to jatuh ke default untuk kedua tanggal', () => {
    const f = parseFilters('?from=2011-05-01&to=2011-01-01&grain=DAY')
    expect(f.from).toBeUndefined()
    expect(f.to).toBeUndefined()
    expect(f.grain).toBe('DAY')
  })
  it('countries kosong dan default tidak muncul di URL', () => {
    expect(serializeFilters(DEFAULT_FILTERS)).toBe('')
    expect(serializeFilters({ ...DEFAULT_FILTERS, countries: [] })).not.toContain('countr')
  })
  it('nilai country kosong dibuang', () => {
    expect(parseFilters('?country=&country=EIRE').countries).toEqual(['EIRE'])
  })
})
