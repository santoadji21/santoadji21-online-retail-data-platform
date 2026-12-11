import { describe, expect, it } from 'vitest'
import { overviewCountriesTable } from './overviewCountries'

const rows = [
  { country: 'United Kingdom', revenue: '14288773.50', orders: 33000, customers: 5000, sharePct: 83.7, yoyPct: 4.2 },
  { country: 'Bahrain', revenue: '548.40', orders: 2, customers: 1, sharePct: 0.003, yoyPct: null },
]
const ctx = { lang: 'id' as const, from: '2010-01-01', to: '2010-12-31', now: new Date('2026-12-11T10:30:00Z') }

describe('overviewCountriesTable', () => {
  const t = overviewCountriesTable(rows, ctx)
  it('judul, nama berkas, jumlah baris dan kolom', () => {
    expect(t.title).toBe('Revenue per negara')
    expect(t.filename).toBe('retail-overview-negara-2010-01-01_2010-12-31')
    expect(t.rows).toHaveLength(2)
    expect(t.columns).toHaveLength(6)
    expect(t.rows[0]).toMatchObject({ country: 'United Kingdom', revenue: '14288773.50', share: 83.7, yoy: 4.2 })
    expect(t.rows[1].yoy).toBeNull()
  })
  it('tipe kolom benar', () => {
    expect(t.columns.find((c) => c.key === 'revenue')?.type).toBe('money')
    expect(t.columns.find((c) => c.key === 'orders')?.type).toBe('integer')
  })
  it('bahasa Inggris dan tanpa Customer ID', () => {
    expect(overviewCountriesTable(rows, { ...ctx, lang: 'en' }).title).toBe('Revenue by country')
    expect(JSON.stringify(t)).not.toMatch(/customerId|customer_id/i)
  })
})
