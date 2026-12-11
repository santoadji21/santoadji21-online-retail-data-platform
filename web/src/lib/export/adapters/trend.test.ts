import { describe, expect, it } from 'vitest'
import type { TrendPointData } from '../../chart'
import { trendTable } from './trend'

const pts = [
  { period: '2011-10', revenue: '1000000.50', orders: 2000, customers: 900, isPartial: false, lastYearRevenue: '900000.00', yoyPct: 11.1 },
  { period: '2011-12', revenue: '300000.00', orders: 700, customers: 300, isPartial: true, lastYearRevenue: null, yoyPct: null },
] as unknown as TrendPointData[]
const ctx = { lang: 'id' as const, from: '2011-01-01', to: '2011-12-09', grain: 'MONTH' as const, compareLastYear: true, now: new Date('2026-12-11T10:30:00Z') }

describe('trendTable', () => {
  const t = trendTable(pts, ctx)
  it('judul mengikuti granularitas dan bahasa; nama berkas memuat granularitas dan rentang', () => {
    expect(t.title).toBe('Revenue per bulan')
    expect(trendTable(pts, { ...ctx, lang: 'en', grain: 'QUARTER' }).title).toBe('Revenue per quarter')
    expect(t.filename).toBe('retail-revenue-month-2011-01-01_2011-12-09')
    expect(trendTable(pts, { ...ctx, grain: 'WEEK_RETAIL' }).filename).toBe('retail-revenue-week-retail-2011-01-01_2011-12-09')
  })
  it('baris dan kolom mengikuti tabel tren, termasuk tahun lalu dan YoY', () => {
    expect(t.columns.map((c) => c.key)).toEqual(['period', 'revenue', 'orders', 'customers', 'partial', 'lastYear', 'yoy'])
    expect(t.rows[0]).toMatchObject({ period: '2011-10', revenue: '1000000.50', orders: 2000, customers: 900, partial: '', lastYear: '900000.00', yoy: 11.1 })
    expect(t.rows[1]).toMatchObject({ partial: 'Ya', lastYear: null, yoy: null })
  })
  it('tanpa perbandingan tahun lalu: kolom lastYear dan yoy tidak ada', () => {
    const n = trendTable(pts, { ...ctx, compareLastYear: false })
    expect(n.columns.map((c) => c.key)).toEqual(['period', 'revenue', 'orders', 'customers', 'partial'])
    expect(Object.keys(n.rows[0])).not.toContain('lastYear')
  })
  it('catatan parsial muncul karena rentang menyentuh Desember 2011', () => {
    expect(t.meta.some((m) => m.label === 'Catatan')).toBe(true)
  })
})
