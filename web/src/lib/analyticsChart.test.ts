import { describe, expect, it } from 'vitest'
import type { GrowthBridge, YearForecast } from '../gql/analytics'
import { bridgeAxisMin, buildBridgeOption, buildForecastOption, INSIGHT_COLOR_TOKENS, insightPaletteFromColors, signedMoney, signedPct } from './analyticsChart'
import { componentsUsedBy, ECHARTS_USED } from './echartsRegistry'

const palette = insightPaletteFromColors(Object.fromEntries(Object.values(INSIGHT_COLOR_TOKENS).map((t) => [t, `c:${t}`])))
type Series = { id: string; data: (number | null)[]; lineStyle?: { type?: string }; stack?: string; itemStyle?: { color: string } }
const seriesOf = (o: unknown) => (o as { series: Series[] }).series
const byId = (o: unknown, id: string) => seriesOf(o).find((s) => s.id === id)!

const POINTS: YearForecast['points'] = [
  { retailWeek: 1, weekStart: '2011-01-30', actual: '100.00', projected: null, low: null, high: null },
  { retailWeek: 2, weekStart: '2011-02-06', actual: '120.50', projected: null, low: null, high: null },
  { retailWeek: 3, weekStart: '2011-02-13', actual: null, projected: '130.00', low: '110.00', high: '150.00' },
  { retailWeek: 4, weekStart: '2011-02-20', actual: null, projected: '140.00', low: '115.00', high: '170.00' },
]

describe('buildForecastOption', () => {
  it('aktual, proyeksi, rendah dan pita berasal dari points; null berarti tanpa titik', () => {
    const o = buildForecastOption(POINTS, { palette, lang: 'id' })
    expect(byId(o, 'actual').data).toEqual([100, 120.5, null, null])
    expect(byId(o, 'band-low').data).toEqual([null, null, 110, 115])
    expect(byId(o, 'band').data).toEqual([null, null, 40, 55])
    expect(byId(o, 'band').stack).toBe('band')
  })
  it('pita tidak ditampilkan pada minggu yang punya aktual (minggu parsial)', () => {
    const pts = [...POINTS.slice(0, 2), { retailWeek: 3, weekStart: '2011-02-13', actual: '125.00', projected: '130.00', low: '90.00', high: '150.00' }, POINTS[3]]
    const o = buildForecastOption(pts, { palette, lang: 'id' })
    expect(byId(o, 'band-low').data).toEqual([null, null, null, 115])
    expect(byId(o, 'band').data).toEqual([null, null, null, 55])
  })
  it('proyeksi putus-putus dan tersambung ke titik aktual terakhir', () => {
    const o = buildForecastOption(POINTS, { palette, lang: 'id' })
    expect(byId(o, 'projected').lineStyle?.type).toBe('dashed')
    expect(byId(o, 'projected').data).toEqual([null, 120.5, 130, 140])
  })
  it('garis basis hanya ada bila basis diberikan, berwarna muted', () => {
    expect(seriesOf(buildForecastOption(POINTS, { palette, lang: 'id' })).some((s) => s.id === 'basis')).toBe(false)
    const o = buildForecastOption(POINTS, { palette, lang: 'id', basis: new Map([[1, '90.00'], [3, '95.00']]) })
    expect(byId(o, 'basis').data).toEqual([90, null, 95, null])
    expect((byId(o, 'basis') as unknown as { itemStyle: { color: string } }).itemStyle.color).toBe('c:fg.muted')
  })
  it('hanya memakai komponen ECharts yang terdaftar', () => {
    const used = componentsUsedBy(buildForecastOption(POINTS, { palette, lang: 'en', basis: new Map() }))
    for (const name of used) expect(Object.keys(ECHARTS_USED)).toContain(name)
  })
  it('tooltip prakiraan: baris aktual/proyeksi/basis, selisih bertanda vs tahun basis, kisaran untuk minggu depan', () => {
    const o = buildForecastOption(POINTS, { palette, lang: 'id', basis: new Map([[1, '80.00'], [3, '160.00']]), basisYear: 2010 }) as { tooltip: { formatter: (p: unknown) => string } }
    const w1 = o.tooltip.formatter([{ dataIndex: 0 }])
    expect(w1).toContain('Aktual')
    expect(w1).toContain('▲')
    expect(w1).toContain('+25,0%')
    expect(w1).toContain('vs TR 2010')
    const w3 = o.tooltip.formatter([{ dataIndex: 2 }])
    expect(w3).toContain('Proyeksi')
    expect(w3).toContain('▼')
    expect(w3).toContain('Kisaran')
  })
  it('mode kumulatif menjumlahkan aktual dan melanjutkan proyeksi dari total aktual; pita tidak digambar', () => {
    const o = buildForecastOption(POINTS, { palette, lang: 'id', mode: 'cumulative' })
    expect(byId(o, 'actual').data).toEqual([100, 220.5, null, null])
    expect(byId(o, 'projected').data).toEqual([null, 220.5, 350.5, 490.5])
    expect(byId(o, 'band').data.every((v) => v === null)).toBe(true)
  })
  it('mode mingguan: area pada aktual dan garis rata-rata', () => {
    const o = buildForecastOption(POINTS, { palette, lang: 'id' })
    const a = byId(o, 'actual') as unknown as { areaStyle: unknown; markLine: { data: { yAxis: number }[] } }
    expect(a.areaStyle).toBeTruthy()
    expect(a.markLine.data[0].yAxis).toBeCloseTo(110.25)
  })
  it('tooltip memakai string asli dan nama sesuai bahasa', () => {
    const o = buildForecastOption(POINTS, { palette, lang: 'en' }) as { tooltip: { formatter: (p: unknown) => string } }
    const html = o.tooltip.formatter([{ dataIndex: 2 }])
    expect(html).toContain('Week 3')
    expect(html).toContain('£130')
    expect(html).toContain('£110 – £150')
  })
  it('tanpa titik tidak melempar', () => {
    expect(() => buildForecastOption([], { palette, lang: 'id' })).not.toThrow()
  })
})

const BRIDGE: GrowthBridge = {
  yearFrom: 2010,
  yearTo: 2011,
  throughWeek: 44,
  revenueFrom: '1000.00',
  revenueTo: '1100.00',
  effects: [
    { key: 'customers', amount: '150.00', pct: 15 },
    { key: 'frequency', amount: '-50.00', pct: -5 },
    { key: 'unitsPerOrder', amount: '20.00', pct: 2 },
    { key: 'pricePerUnit', amount: '-20.00', pct: -2 },
  ],
}

describe('buildBridgeOption', () => {
  const o = buildBridgeOption(BRIDGE, { palette, lang: 'id' })
  it('6 kategori: awal, empat efek, akhir', () => {
    expect((o as { xAxis: { data: string[] } }).xAxis.data).toEqual(['TR 2010', 'Pelanggan aktif', 'Pesanan per pelanggan', 'Unit per pesanan', 'Harga per unit', 'TR 2011'])
  })
  it('waterfall: basis transparan = min(sebelum, sesudah), tinggi batang = |efek|', () => {
    expect(byId(o, 'base').data).toEqual([0, 1000, 1100, 1100, 1100, 0])
    expect(byId(o, 'total').data).toEqual([1000, null, null, null, null, 1100])
    expect(byId(o, 'up').data).toEqual([null, 150, null, 20, null, null])
    expect(byId(o, 'down').data).toEqual([null, null, 50, null, 20, null])
  })
  it('jumlah berjalan berakhir di revenueTo bila efek menjumlah selisih', () => {
    const net = BRIDGE.effects.reduce((s, e) => s + Number(e.amount), 0)
    expect(Number(BRIDGE.revenueFrom) + net).toBe(Number(BRIDGE.revenueTo))
  })
  it('naik dan turun memakai token delta; total memakai token total', () => {
    expect(byId(o, 'up').itemStyle?.color).toBe('c:delta.up.fg')
    expect(byId(o, 'down').itemStyle?.color).toBe('c:delta.down.fg')
    expect(byId(o, 'total').itemStyle?.color).toBe('c:bar.to')
  })
  it('tooltip menampilkan jumlah dan persen bertanda', () => {
    const html = (o as { tooltip: { formatter: (p: unknown) => string } }).tooltip.formatter([{ dataIndex: 2 }])
    expect(html).toContain('-£50,00')
    expect(html).toContain('-5,0%')
  })
  it('tooltip efek memuat panah arah dan revenue sesudah efek (berjalan dari revenue awal)', () => {
    const f = (o as { tooltip: { formatter: (p: unknown) => string } }).tooltip.formatter
    const html = f([{ dataIndex: 2 }])
    expect(html).toContain('▼')
    expect(html).toContain('Revenue sesudah efek ini')
    const first = f([{ dataIndex: 1 }])
    expect(first).toContain('Revenue sesudah efek ini')
  })
  it('layar sempit memutar label kategori agar tidak bertabrakan', () => {
    const n = buildBridgeOption(BRIDGE, { palette, lang: 'id', narrow: true }) as { xAxis: { axisLabel: { rotate?: number } } }
    expect(n.xAxis.axisLabel.rotate).toBe(90)
    expect((o as unknown as { xAxis: { axisLabel: { rotate?: number } } }).xAxis.axisLabel.rotate).toBeUndefined()
  })
  it('hanya komponen terdaftar', () => {
    for (const name of componentsUsedBy(o)) expect(Object.keys(ECHARTS_USED)).toContain(name)
  })
})

describe('format bertanda', () => {
  it('signedPct', () => {
    expect(signedPct(12.34, 'id')).toBe('+12,3%')
    expect(signedPct(-4.5, 'en')).toBe('-4.5%')
    expect(signedPct(0, 'en')).toBe('0.0%')
  })
  it('signedMoney', () => {
    expect(signedMoney('150000.00', 'en')).toBe('+£150K')
    expect(signedMoney('-50.00', 'id')).toBe('-£50,00')
  })
})

describe('bridgeAxisMin', () => {
  it('memotong sumbu bila efek kecil terhadap total, tetap 0 bila rentang besar', () => {
    expect(bridgeAxisMin(7_000_000, 7_300_000)).toBe(6_000_000)
    expect(bridgeAxisMin(1000, 2000)).toBe(0)
    expect(bridgeAxisMin(-5, 10)).toBe(0)
  })
})
