import { describe, expect, it } from 'vitest'
import { clusterCountries, kmeans, silhouette } from './countryCluster'
import { derive, type CountryRow } from './countryInsights'

const R = (country: string, revenue: number, orders: number, customers: number): CountryRow => ({ country, continent: 'Europe', revenue: revenue.toFixed(2), orders, customers, sharePct: 0, yoyPct: null })

describe('kmeans', () => {
  it('memisahkan dua gumpalan yang jelas, deterministik', () => {
    const pts: [number, number, number][] = [[0, 0, 0], [0.1, 0, 0], [0, 0.1, 0], [10, 10, 10], [10.1, 10, 10], [10, 10.1, 10]]
    const a = kmeans(pts, 2)
    const b = kmeans(pts, 2)
    expect(a.labels).toEqual(b.labels)
    expect(new Set(a.labels.slice(0, 3)).size).toBe(1)
    expect(new Set(a.labels.slice(3)).size).toBe(1)
    expect(a.labels[0]).not.toBe(a.labels[3])
    expect(silhouette(pts, a.labels, 2)).toBeGreaterThan(0.9)
  })
})

describe('clusterCountries', () => {
  // 4 negara besar-loyal, 4 kecil berpesanan rendah, 1 data tipis.
  const rows = derive([
    R('A', 900000, 3000, 300), R('B', 800000, 2800, 280), R('C', 700000, 2500, 260), R('D', 650000, 2400, 250),
    R('E', 20000, 200, 60), R('F', 22000, 210, 65), R('G', 18000, 190, 55), R('H', 21000, 205, 62),
    R('T', 500, 3, 2),
  ])
  const r = clusterCountries(rows)!
  it('menandai data tipis sebagai tidak terklaster', () => {
    expect(r.excluded).toEqual(['T'])
    expect(r.assignment.has('T')).toBe(false)
  })
  it('klaster 0 = revenue rata-rata tertinggi, anggota urut revenue turun, level revenue tinggi', () => {
    expect(r.clusters[0].members.map((m) => m.country)).toEqual(['A', 'B', 'C', 'D'])
    expect(r.clusters[0].revenueLevel).toBe('high')
    expect(r.clusters[r.k - 1].revenueLevel).toBe('low')
    expect(r.assignment.get('E')).toBe(r.k - 1)
  })
  it('terlalu sedikit negara -> null', () => {
    expect(clusterCountries(rows.slice(0, 4))).toBeNull()
  })
})
