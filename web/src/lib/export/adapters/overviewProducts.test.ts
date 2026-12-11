import { describe, expect, it } from 'vitest'
import { overviewProductsTable } from './overviewProducts'

const rows = [
  { stockCode: '23843', description: 'PAPER CRAFT, LITTLE BIRDIE', units: 80995, revenue: '168469.60', sharePct: 1.0 },
  { stockCode: '85123A', description: 'WHITE HANGING HEART', units: 5000, revenue: '90000.00', sharePct: 0.5 },
]
const ctx = { lang: 'id' as const, from: '2011-01-01', to: '2011-11-30', now: new Date('2026-12-11T10:30:00Z') }

describe('overviewProductsTable', () => {
  const t = overviewProductsTable(rows, ctx)
  it('judul, nama berkas, jumlah baris dan kolom', () => {
    expect(t.title).toBe('Produk teratas')
    expect(t.filename).toBe('retail-overview-produk-2011-01-01_2011-11-30')
    expect(t.rows).toHaveLength(2)
    expect(t.columns).toHaveLength(6)
    expect(t.rows[0]).toMatchObject({ rank: 1, code: '23843', revenue: '168469.60', units: 80995 })
  })
  it('tipe kolom benar', () => {
    expect(t.columns.find((c) => c.key === 'revenue')?.type).toBe('money')
    expect(t.columns.find((c) => c.key === 'units')?.type).toBe('integer')
    expect(t.columns.find((c) => c.key === 'share')?.type).toBe('percent')
  })
  it('bahasa Inggris dan tanpa Customer ID', () => {
    const en = overviewProductsTable(rows, { ...ctx, lang: 'en' })
    expect(en.title).toBe('Top products')
    expect(JSON.stringify(t)).not.toMatch(/customerId|customer_id/i)
  })
})
