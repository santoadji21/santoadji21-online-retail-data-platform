import { describe, expect, it } from 'vitest'
import { derive, type CountryRow } from '../../countryInsights'
import { countriesTable } from './countries'

const rows: CountryRow[] = [
  { country: 'United Kingdom', continent: 'Europe', revenue: '14288773.50', orders: 33000, customers: 5000, sharePct: 83.7, yoyPct: 4.2 },
  { country: 'Bahrain', continent: 'Asia', revenue: '548.40', orders: 2, customers: 1, sharePct: 0.003, yoyPct: null },
]
const ctx = { lang: 'id' as const, from: '2010-01-01', to: '2010-12-31', now: new Date('2026-12-11T10:30:00Z') }

describe('countriesTable', () => {
  const t = countriesTable(derive(rows), ctx)
  it('judul, nama berkas, dan baris sesuai layar', () => {
    expect(t.title).toBe('Perbandingan negara')
    expect(t.filename).toBe('retail-negara-2010-01-01_2010-12-31')
    expect(t.rows).toHaveLength(2)
    expect(t.rows[0]).toMatchObject({ country: 'United Kingdom', revenue: '14288773.50', share: 83.7, orders: 33000, yoy: 4.2, thin: '' })
  })
  it('rasio turunan dibulatkan dua desimal; yang tidak terdefinisi kosong', () => {
    expect(t.rows[0].aov).toBe('432.99')
    expect(t.rows[0].rpc).toBe('2857.75')
    expect(t.rows[0].opc).toBe(6.6)
    expect(t.rows[1].yoy).toBeNull()
  })
  it('negara dengan pelanggan sedikit ditandai data tipis', () => {
    expect(t.rows[1].thin).toBe('Ya')
    expect(countriesTable(derive(rows), { ...ctx, lang: 'en' }).rows[1].thin).toBe('Yes')
  })
  it('label benua mengikuti bahasa', () => {
    expect(t.rows[0].continent).toBe('Eropa')
    expect(countriesTable(derive(rows), { ...ctx, lang: 'en' }).rows[0].continent).toBe('Europe')
  })
  it('filter benua yang aktif masuk ke meta', () => {
    const m = countriesTable(derive(rows), { ...ctx, continentLabel: 'Eropa' }).meta
    expect(m).toContainEqual({ label: 'Benua', value: 'Eropa' })
  })
  it('kolom bertipe benar dan tanpa Customer ID', () => {
    expect(t.columns.find((c) => c.key === 'opc')?.type).toBe('decimal')
    expect(JSON.stringify(t)).not.toMatch(/customerId|customer_id/i)
  })
})
