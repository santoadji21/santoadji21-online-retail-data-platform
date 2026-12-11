import { describe, expect, it } from 'vitest'
import { productsTable, type ProductExportRow } from './products'

const rows: ProductExportRow[] = [
  { stockCode: '23843', description: 'PAPER CRAFT , LITTLE BIRDIE', units: 80995, revenue: '168469.60', sharePct: 0.99, orders: 1, customers: 1, bulkDriven: true },
  { stockCode: '85123A', description: 'WHITE HANGING HEART T-LIGHT HOLDER', units: 5000, revenue: '12000.50', sharePct: 0.07, orders: 300, customers: 120, bulkDriven: false },
]
const now = new Date('2026-12-11T10:30:00Z')

describe('productsTable', () => {
  const ctx = { lang: 'id' as const, from: '2011-01-01', to: '2011-11-30', countries: ['United Kingdom'], sortLabel: 'Revenue', now }
  const t = productsTable(rows, ctx)

  it('judul, nama berkas, dan jumlah baris mengikuti layar', () => {
    expect(t.title).toBe('Produk teratas')
    expect(t.filename).toBe('retail-produk-2011-01-01_2011-11-30')
    expect(t.rows).toHaveLength(2)
    expect(t.rows[0]).toMatchObject({ rank: 1, code: '23843', revenue: '168469.60', units: 80995, share: 0.99, bulk: 'Massal' })
    expect(t.rows[1]).toMatchObject({ rank: 2, bulk: '' })
  })
  it('kolom bertipe dan berurutan, kepala mengikuti bahasa', () => {
    expect(t.columns.map((c) => c.key)).toEqual(['rank', 'code', 'name', 'revenue', 'units', 'orders', 'customers', 'share', 'bulk'])
    expect(t.columns.find((c) => c.key === 'revenue')).toMatchObject({ header: 'Revenue', type: 'money' })
    const en = productsTable(rows, { ...ctx, lang: 'en' })
    expect(en.title).toBe('Top products')
    expect(en.rows[0].bulk).toBe('Bulk')
  })
  it('meta memuat rentang data, mata uang, periode, negara, urutan, dan waktu pembuatan', () => {
    const m = Object.fromEntries(t.meta.map((x) => [x.label, x.value]))
    expect(m['Rentang data']).toBe('2009-12-01 - 2011-12-09')
    expect(m['Mata uang']).toBe('GBP (£)')
    expect(m['Periode']).toBe('2011-01-01 - 2011-11-30')
    expect(m['Negara']).toBe('United Kingdom')
    expect(m['Urutan']).toBe('Revenue')
    expect(m['Dibuat pada']).toBe('2026-12-11 10:30 UTC')
    expect(m['Catatan']).toBeUndefined()
  })
  it('tanpa filter: periode seluruh data, semua negara, dan catatan parsial karena Desember 2011', () => {
    const all = productsTable(rows, { lang: 'id', sortLabel: 'Revenue', now })
    const m = Object.fromEntries(all.meta.map((x) => [x.label, x.value]))
    expect(all.filename).toBe('retail-produk-2009-12-01_2011-12-09')
    expect(m['Negara']).toBe('Semua')
    expect(m['Catatan']).toContain('parsial')
  })
  it('tidak memuat field di luar kolom (tidak ada Customer ID)', () => {
    const json = JSON.stringify(t)
    expect(json).not.toMatch(/customerId|customer_id/i)
    expect(Object.keys(t.rows[0]).sort()).toEqual(t.columns.map((c) => c.key).sort())
  })
})
