import { describe, expect, it } from 'vitest'
import { continentSummary, derive, insights, sortRows, type CountryRow } from './countryInsights'

const R = (country: string, continent: string, revenue: string, orders: number, customers: number, sharePct: number, yoyPct: number | null): CountryRow => ({ country, continent, revenue, orders, customers, sharePct, yoyPct })
const ROWS = [
  R('United Kingdom', 'Europe', '800.00', 180, 100, 80, 5),
  R('Germany', 'Europe', '100.00', 20, 10, 10, 30),
  R('Japan', 'Asia', '60.00', 12, 5, 6, 90),
  R('Brazil', 'South America', '40.00', 4, 1, 4, null),
]

describe('derive', () => {
  it('AOV, revenue/pelanggan, pesanan/pelanggan, dan penanda data tipis (< 10 pelanggan)', () => {
    const d = derive(ROWS)
    expect(d[1].aov).toBe(5)
    expect(d[1].revPerCustomer).toBe(10)
    expect(d[1].ordersPerCustomer).toBe(2)
    expect(d.map((r) => r.thin)).toEqual([false, false, true, true])
  })
})

describe('continentSummary', () => {
  it('menjumlah per benua, porsi terhadap total, urut revenue turun', () => {
    const c = continentSummary(ROWS)
    expect(c.map((x) => x.continent)).toEqual(['Europe', 'Asia', 'South America'])
    expect(c[0].revenue).toBe(900)
    expect(c[0].sharePct).toBeCloseTo(90)
    expect(c[0].countries).toBe(2)
    expect(c[0].aov).toBeCloseTo(900 / 200)
  })
  it('tanpa UK: porsi dihitung ulang terhadap sisanya', () => {
    const c = continentSummary(ROWS, { excludeUk: true })
    expect(c[0].continent).toBe('Europe')
    expect(c[0].revenue).toBe(100)
    expect(c[0].sharePct).toBeCloseTo(50)
    expect(c.reduce((s, x) => s + x.sharePct, 0)).toBeCloseTo(100)
  })
})

describe('insights', () => {
  const i = insights(ROWS)
  it('konsentrasi: top-1, top-3 dan HHI', () => {
    expect(i.top1).toEqual({ country: 'United Kingdom', sharePct: 80 })
    expect(i.top3Pct).toBeCloseTo(96)
    expect(i.hhi).toBeCloseTo(6400 + 100 + 36 + 16)
  })
  it('pertumbuhan terbaik/terburuk hanya dari negara bukan data tipis dan ber-YoY', () => {
    expect(i.bestGrowth?.country).toBe('Germany')
    expect(i.worstGrowth?.country).toBe('United Kingdom')
  })
  it('AOV tertinggi butuh >= 20 pesanan; paling loyal butuh >= 10 pelanggan', () => {
    expect(i.topAov?.country).toBe('Germany')
    expect(i.mostLoyal?.country).toBe('Germany')
    expect(i.thinCount).toBe(2)
  })
  it('daftar kosong tidak melempar', () => {
    const e = insights([])
    expect(e.top1).toBeNull()
    expect(e.bestGrowth).toBeNull()
  })
})

describe('sortRows', () => {
  const d = derive(ROWS)
  it('urut numerik dan arah; null selalu di akhir', () => {
    expect(sortRows(d, 'yoyPct', 'desc').map((r) => r.country)).toEqual(['Japan', 'Germany', 'United Kingdom', 'Brazil'])
    expect(sortRows(d, 'yoyPct', 'asc').map((r) => r.country)).toEqual(['United Kingdom', 'Germany', 'Japan', 'Brazil'])
  })
  it('urut nama', () => {
    expect(sortRows(d, 'country', 'asc')[0].country).toBe('Brazil')
  })
})
