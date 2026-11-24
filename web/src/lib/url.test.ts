import { describe, expect, it } from 'vitest'
import { DEFAULT_FILTERS, GRAIN_LABEL, GRAINS, parseFilters, serializeFilters } from './url'

describe('url filters', () => {
  it('round-trip serialize lalu parse', () => {
    const s = {
      from: '2010-01-01',
      to: '2010-12-31',
      grain: 'QUARTER' as const,
      countries: ['EIRE', 'United Kingdom'], // sudah ternormalisasi (terurut)
      compareLastYear: false,
    }
    expect(parseFilters(serializeFilters(s))).toEqual(s)
    expect(parseFilters(serializeFilters({ ...s, compareLastYear: true }))).toEqual({ ...s, compareLastYear: true })
  })
  it('bandingkan tahun lalu default AKTIF: param dihilangkan; mati ditulis eksplisit yoy=0', () => {
    expect(DEFAULT_FILTERS.compareLastYear).toBe(true)
    expect(serializeFilters({ ...DEFAULT_FILTERS, compareLastYear: true })).toBe('')
    expect(serializeFilters({ ...DEFAULT_FILTERS, compareLastYear: false })).toBe('?yoy=0')
    expect(parseFilters('').compareLastYear).toBe(true)
    expect(parseFilters('?yoy=0').compareLastYear).toBe(false)
    expect(parseFilters('?yoy=1').compareLastYear).toBe(true)
    expect(parseFilters('?yoy=aneh').compareLastYear).toBe(true)
  })
  it('string kosong menghasilkan default', () => {
    expect(parseFilters('')).toEqual(DEFAULT_FILTERS)
    expect(DEFAULT_FILTERS.grain).toBe('MONTH')
  })
  it('nilai rusak jatuh ke default (tanggal tidak valid, grain tidak dikenal)', () => {
    expect(parseFilters('?from=abc&grain=NOPE')).toEqual(DEFAULT_FILTERS)
    expect(parseFilters('?from=2011-13-40&to=2011-02-30')).toEqual(DEFAULT_FILTERS)
  })
  it('grain selain MONTH, QUARTER, YEAR dipaksa MONTH', () => {
    for (const g of ['DAY', 'WEEK_RETAIL', 'PERIOD_RETAIL', 'RETAIL_YEAR', 'FISCAL_YEAR']) {
      expect(parseFilters(`?grain=${g}`).grain).toBe('MONTH')
    }
    expect(parseFilters('?grain=QUARTER').grain).toBe('QUARTER')
    expect(parseFilters('?grain=YEAR').grain).toBe('YEAR')
  })
  it('GRAINS dan label', () => {
    expect([...GRAINS]).toEqual(['MONTH', 'QUARTER', 'YEAR'])
    expect(GRAIN_LABEL).toEqual({ MONTH: 'Bulanan', QUARTER: 'Kuartal', YEAR: 'Tahunan' })
  })
  it('format tanggal harus ISO ketat', () => {
    expect(parseFilters('?from=2010-1-1').from).toBeUndefined()
    expect(parseFilters('?from=2010/01/01').from).toBeUndefined()
  })
  it('from > to jatuh ke default untuk kedua tanggal', () => {
    const f = parseFilters('?from=2011-05-01&to=2011-01-01&grain=QUARTER')
    expect(f.from).toBeUndefined()
    expect(f.to).toBeUndefined()
    expect(f.grain).toBe('QUARTER')
  })
  it('countries kosong dan default tidak muncul di URL', () => {
    expect(serializeFilters(DEFAULT_FILTERS)).toBe('')
    expect(serializeFilters({ ...DEFAULT_FILTERS, countries: [] })).not.toContain('countr')
  })
  it('nilai country kosong dibuang', () => {
    expect(parseFilters('?country=&country=EIRE').countries).toEqual(['EIRE'])
  })
  it('countries di-dedupe dan diurutkan saat parse', () => {
    expect(parseFilters('?country=EIRE&country=EIRE&country=France').countries).toEqual(['EIRE', 'France'])
    expect(parseFilters('?country=France&country=EIRE').countries).toEqual(['EIRE', 'France'])
  })
  it('serialize menormalkan urutan dan duplikat countries', () => {
    const a = serializeFilters({ ...DEFAULT_FILTERS, countries: ['France', 'EIRE', 'EIRE'] })
    const b = serializeFilters({ ...DEFAULT_FILTERS, countries: ['EIRE', 'France'] })
    expect(a).toBe(b)
    expect(a).toBe('?country=EIRE&country=France')
  })
  it('country dibatasi 50 (sama dengan MaxCountries API)', () => {
    const qs = '?' + Array.from({ length: 51 }, (_, i) => `country=C${String(i).padStart(2, '0')}`).join('&')
    const c = parseFilters(qs).countries
    expect(c).toHaveLength(50)
    expect(c[0]).toBe('C00')
    expect(serializeFilters({ ...DEFAULT_FILTERS, countries: Array.from({ length: 60 }, (_, i) => `C${String(i).padStart(2, '0')}`) }).split('country=').length - 1).toBe(50)
  })
  it('nama country lebih dari 100 karakter dibuang, tepat 100 lolos', () => {
    const ok = 'a'.repeat(100)
    const c = parseFilters(`?country=${'b'.repeat(101)}&country=${ok}&country=France`).countries
    expect(c).toEqual(['France', ok])
  })
})
