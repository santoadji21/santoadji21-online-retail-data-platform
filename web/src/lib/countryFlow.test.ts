import { describe, expect, it } from 'vitest'
import { buildFlow, OTHERS } from './countryFlow'
import type { CountryRow } from './countryInsights'

const R = (country: string, continent: string, revenue: string): CountryRow => ({ country, continent, revenue, orders: 1, customers: 1, sharePct: 0, yoyPct: null })
const P1 = [R('United Kingdom', 'Europe', '100.00'), R('Germany', 'Europe', '20.00'), R('Japan', 'Asia', '10.00'), R('Brazil', 'South America', '5.00')]
const P2 = [R('United Kingdom', 'Europe', '200.00'), R('Germany', 'Europe', '10.00'), R('Japan', 'Asia', '30.00'), R('Spain', 'Europe', '2.00')]
const IN = [{ id: 'a', label: 'A', partial: false, rows: P1 }, { id: 'b', label: 'B', partial: true, rows: P2 }]

describe('buildFlow', () => {
  it('negara: kunci teratas konsisten, sisanya jadi Others, total sama dengan jumlah baris', () => {
    const f = buildFlow(IN, { group: 'country', top: 2 })
    expect(f.keys).toEqual(['United Kingdom', 'Japan', OTHERS])
    expect(f.periods[0].segments.map((s) => s.value)).toEqual([100, 10, 25])
    expect(f.periods[1].segments.map((s) => s.value)).toEqual([200, 30, 12])
    expect(f.periods[0].total).toBe(135)
    expect(f.periods[1].partial).toBe(true)
  })
  it('tanpa UK membuang UK dari semua periode', () => {
    const f = buildFlow(IN, { group: 'country', top: 2, excludeUk: true })
    expect(f.keys).not.toContain('United Kingdom')
    expect(f.periods[0].total).toBe(35)
  })
  it('per benua; tanpa Others bila kunci <= top; kunci hilang di satu periode bernilai 0', () => {
    const f = buildFlow(IN, { group: 'continent', top: 4 })
    expect(f.keys).toEqual(['Europe', 'Asia', 'South America'])
    expect(f.periods[1].segments[2].value).toBe(0)
  })
  it('input kosong tidak melempar', () => {
    expect(buildFlow([{ id: 'a', label: 'A', partial: false, rows: [] }], { group: 'country' }).keys).toEqual([])
  })
})
