import { describe, expect, it } from 'vitest'
import { buildTrendOption, describeTrend, trendTooltip, type TrendPointData } from './chart'

const pts: TrendPointData[] = [
  { period: '2010-12', periodStart: '2010-12-01', periodEnd: '2010-12-31', revenue: '1000.50', orders: 1, units: 2, customers: 1, lastYearRevenue: '900.25', yoyPct: 11.13, isPartial: false },
  { period: '2011-12', periodStart: '2011-12-01', periodEnd: '2011-12-31', revenue: '500.00', orders: 1, units: 2, customers: 1, lastYearRevenue: null, yoyPct: null, isPartial: true },
]

describe('buildTrendOption', () => {
  it('menandai titik parsial dengan gaya berbeda dari titik penuh', () => {
    const o = buildTrendOption(pts, { compareLastYear: false })
    const data = (o.series as any[])[0].data
    expect(data[0].itemStyle).toBeUndefined()
    expect(data[1].itemStyle).toBeDefined()
    expect(data[1].itemStyle.opacity).toBeLessThan(1)
  })

  it('tanpa bandingkan tahun lalu: hanya satu seri', () => {
    expect((buildTrendOption(pts, { compareLastYear: false }).series as any[]).length).toBe(1)
  })

  it('overlay LY membuang titik null (celah, bukan nol)', () => {
    const series = buildTrendOption(pts, { compareLastYear: true }).series as any[]
    expect(series.length).toBe(2)
    expect(series[1].data[0]).toBe(900.25)
    expect(series[1].data[1]).toBeNull()
    expect(series[1].connectNulls).toBe(false)
  })

  it('sumbu x memakai label period', () => {
    expect((buildTrendOption(pts, { compareLastYear: false }).xAxis as any).data).toEqual(['2010-12', '2011-12'])
  })
})

describe('trendTooltip', () => {
  it('memformat dari string asli dan menandai parsial / LY tidak tersedia', () => {
    const t = trendTooltip(pts[1], true)
    expect(t).toContain('500,00')
    expect(t).toContain('Periode parsial')
    expect(t).toContain('tidak tersedia')
  })
  it('titik penuh: LY dan YoY dari API', () => {
    const t = trendTooltip(pts[0], true)
    expect(t).toContain('1.000,50')
    expect(t).toContain('900,25')
    expect(t).toContain('11,13%')
    expect(t).not.toContain('Periode parsial')
  })
})

describe('tambahan', () => {
  it('period di-escape pada tooltip', () => {
    const t = trendTooltip({ ...pts[0], period: '<img src=x onerror=1>' }, false)
    expect(t).not.toContain('<img')
    expect(t).toContain('&lt;img')
  })
  it('label sumbu y memakai format Indonesia', () => {
    const f = (buildTrendOption(pts, { compareLastYear: false }).yAxis as any).axisLabel.formatter
    expect(f(1200000)).toBe('1.200.000')
    expect(f(0)).toBe('0')
  })
  it('describeTrend', () => {
    const d = describeTrend(pts, 'MONTH')
    expect(d).toContain('Bulanan')
    expect(d).toContain('2 titik')
    expect(d).toContain('periode parsial')
    expect(describeTrend([pts[0]], 'MONTH')).not.toContain('parsial')
  })
})
