import { describe, expect, it } from 'vitest'
import { aggregatePeriods, isThin, peakPeriod, periodEnd, periodLabel, sortRetention, totalNew } from './customers'

const P = (periodStart: string, country: string, newCustomers: number, returningCustomers: number) => ({ periodStart, country, newCustomers, returningCustomers })

describe('lib/customers', () => {
  it('periodEnd bulan dan kuartal', () => {
    expect(periodEnd('2011-12-01', 'MONTH')).toBe('2011-12-31')
    expect(periodEnd('2011-02-01', 'MONTH')).toBe('2011-02-28')
    expect(periodEnd('2011-10-01', 'QUARTER')).toBe('2011-12-31')
    expect(periodEnd('2010-01-01', 'QUARTER')).toBe('2010-03-31')
  })
  it('agregasi per periode menjumlahkan negara; parsial menurut batas data', () => {
    const rows = aggregatePeriods([P('2011-12-01', 'UK', 15, 40), P('2011-11-01', 'UK', 20, 50), P('2011-11-01', 'Germany', 5, 10)], 'MONTH', '2009-12-01', '2011-12-09')
    expect(rows.map((r) => r.periodStart)).toEqual(['2011-11-01', '2011-12-01'])
    expect(rows[0]).toMatchObject({ newCustomers: 25, returningCustomers: 60, partial: false })
    expect(rows[1].partial).toBe(true)
    expect(aggregatePeriods([P('2009-10-01', 'UK', 1, 0)], 'QUARTER', '2009-12-01', '2011-12-09')[0].partial).toBe(true)
  })
  it('total hanya menjumlahkan pelanggan baru; puncak = baru terbanyak', () => {
    const rows = aggregatePeriods([P('2011-10-01', 'UK', 10, 99), P('2011-11-01', 'UK', 30, 99)], 'MONTH', '2009-12-01', '2011-12-09')
    expect(totalNew(rows)).toBe(40)
    expect(peakPeriod(rows)?.periodStart).toBe('2011-11-01')
    expect(peakPeriod([])).toBeNull()
  })
  it('urut retensi dan data tipis', () => {
    const r = (country: string, customers: number, rate: number) => ({ country, customers, repeatCustomers: 0, repeatRatePct: rate, ordersPerCustomer: 1, segments: [] })
    const rows = [r('B', 5, 10), r('A', 5, 90), r('C', 50, 50)]
    expect(sortRetention(rows, { key: 'customers', dir: 'desc' }).map((x) => x.country)).toEqual(['C', 'A', 'B'])
    expect(sortRetention(rows, { key: 'repeatRatePct', dir: 'asc' }).map((x) => x.country)).toEqual(['B', 'C', 'A'])
    expect(sortRetention(rows, { key: 'country', dir: 'desc' }).map((x) => x.country)).toEqual(['C', 'B', 'A'])
    expect(isThin({ customers: 9 })).toBe(true)
    expect(isThin({ customers: 10 })).toBe(false)
  })
  it('label periode', () => {
    const q = (y: string, n: number) => `${y} K${n}`
    expect(periodLabel('2010-10-01', 'QUARTER', q)).toBe('2010 K4')
    expect(periodLabel('2010-10-01', 'MONTH', q)).toBe('2010-10')
  })
})
