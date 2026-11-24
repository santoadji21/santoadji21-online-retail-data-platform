import { describe, expect, it } from 'vitest'
import * as echarts from 'echarts/core'
import { SVGRenderer } from 'echarts/renderers'
import { buildTrendOption, type TrendPalette, type TrendPointData } from './chart'
import { componentsUsedBy, ECHARTS_USED } from './echartsRegistry'

const palette: TrendPalette = {
  barFrom: 'red', barTo: 'blue', lyFrom: 'red', lyTo: 'blue', partialFill: 'gray', partialStroke: 'gray',
  avgline: 'rgb(1, 2, 3)', avglineText: 'rgb(4, 5, 6)', labelBg: 'rgb(7, 8, 9)', fgMuted: 'gray', gridLine: 'gray',
}
const pts = ['2011-01', '2011-02', '2011-03'].map((period, i) => ({ period, revenue: String(1000 * (i + 1)), lastYearRevenue: null, yoyPct: null, isPartial: false })) as unknown as TrendPointData[]
const registered = Object.keys(ECHARTS_USED)

describe('registri ECharts', () => {
  it('setiap komponen yang dipakai opsi tren terdaftar (markLine dst.)', () => {
    const used = componentsUsedBy(buildTrendOption(pts, { compareLastYear: true, palette, lang: 'id' }))
    expect(used.has('MarkLineComponent')).toBe(true)
    expect(used.has('GridComponent')).toBe(true)
    expect(used.has('LegacyGridContainLabel')).toBe(true) // grid.containLabel butuh fitur ini
    for (const name of used) expect(registered, `komponen ${name} belum didaftarkan`).toContain(name)
  })

  it('render SVG sungguhan menggambar garis rata-rata putus-putus', () => {
    echarts.use([...Object.values(ECHARTS_USED), SVGRenderer])
    const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: 600, height: 300 })
    chart.setOption(buildTrendOption(pts, { compareLastYear: false, palette, lang: 'id' }))
    const svg = (chart as unknown as { renderToSVGString: () => string }).renderToSVGString()
    chart.dispose()
    expect(svg).toMatch(/stroke="rgb\(1, 2, 3\)"[^>]*stroke-dasharray/)
  })
})
