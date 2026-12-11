import { describe, expect, it } from 'vitest'
import type { CountryRetention } from '../../../gql/customers'
import type { PeriodRow } from '../../customers'
import { acquisitionTable, retentionTable } from './customers'

const now = new Date('2026-12-11T10:30:00Z')
const periods: PeriodRow[] = [
  { periodStart: '2010-10-01', newCustomers: 707, returningCustomers: 1752, partial: false },
  { periodStart: '2011-10-01', newCustomers: 10, returningCustomers: 20, partial: true },
]
const ret: CountryRetention[] = [
  { country: 'United Kingdom', customers: 5334, repeatCustomers: 3868, repeatRatePct: 72.52, ordersPerCustomer: 7.4321, segments: [] },
  { country: 'Bahrain', customers: 3, repeatCustomers: 1, repeatRatePct: 33.3, ordersPerCustomer: 2, segments: [] },
]

describe('acquisitionTable', () => {
  const ctx = { lang: 'id' as const, from: '2010-01-01', to: '2011-11-30', grain: 'QUARTER' as const, label: (p: string) => `K ${p}`, now }
  const t = acquisitionTable(periods, ctx)
  it('kolom dan baris: baru, returning, aktif = baru + returning, tanda parsial', () => {
    expect(t.title).toBe('Pelanggan baru dan returning')
    expect(t.filename).toBe('retail-pelanggan-kuartal-2010-01-01_2011-11-30')
    expect(t.rows[0]).toMatchObject({ start: '2010-10-01', period: 'K 2010-10-01', new: 707, returning: 1752, active: 2459, partial: '' })
    expect(t.rows[1]).toMatchObject({ partial: 'Ya' })
  })
  it('granularitas masuk meta dan returning tidak dijumlahkan antar baris', () => {
    expect(t.meta).toContainEqual({ label: 'Granularitas', value: 'Kuartal' })
    expect(t.columns.map((c) => c.key)).not.toContain('totalReturning')
  })
  it('bahasa Inggris', () => {
    const en = acquisitionTable(periods, { ...ctx, lang: 'en' })
    expect(en.title).toBe('New and returning customers')
    expect(en.meta).toContainEqual({ label: 'Granularity', value: 'Quarter' })
  })
})

describe('retensiTable', () => {
  const t = retentionTable(ret, { lang: 'id', now })
  it('baris sesuai layar, rasio dibulatkan, data tipis ditandai', () => {
    expect(t.rows[0]).toMatchObject({ country: 'United Kingdom', customers: 5334, repeat: 3868, rate: 72.52, opc: 7.43, thin: '' })
    expect(t.rows[1].thin).toBe('Ya')
  })
  it('meta menyatakan retensi tidak mengikuti filter; nama berkas tanpa rentang pengguna', () => {
    expect(t.meta.some((m) => m.value.includes('tidak mengikuti filter'))).toBe(true)
    expect(t.filename).toBe('retail-retensi-negara')
  })
  it('tanpa Customer ID', () => {
    expect(JSON.stringify(t)).not.toMatch(/customerId|customer_id/i)
  })
})
