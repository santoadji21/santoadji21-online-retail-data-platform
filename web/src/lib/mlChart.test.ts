import { describe, expect, it } from 'vitest'
import { componentsUsedBy, ECHARTS_USED } from './echartsRegistry'
import { buildCalibrationOption, buildRocOption, buildSilhouetteOption, buildValueSplitOption, buildWeightsOption } from './mlChart'
import type { InsightPalette } from './analyticsChart'

const P: InsightPalette = { basis: '#999', actual: '#00f', projected: '#0ff', band: '#0ff', up: '#0a0', down: '#a00', total: '#00f', fgMuted: '#777', fgDefault: '#111', gridLine: '#eee', labelBg: '#fff' }
type Series = { id: string; data: unknown[] }
const series = (o: unknown) => (o as { series: Series[] }).series

describe('mlChart', () => {
  const opts = [
    buildRocOption([{ fpr: 0, tpr: 0 }, { fpr: 1, tpr: 1 }], 0.8, P, 'id'),
    buildCalibrationOption([{ lower: 0, upper: 0.1, predicted: 0.05, actual: 0.04, count: 10 }], P, 'id'),
    buildWeightsOption([{ feature: 'recency_days', weight: 1 }], P, 'id'),
    buildSilhouetteOption([{ k: 3, silhouette: 0.3 }, { k: 4, silhouette: 0.37 }], 4, P, 'id'),
    buildValueSplitOption([{ cluster: 0, label: 'high_value', customers: 1, sharePct: 19, avgRecencyDays: 1, avgOrders: 1, avgRevenue: '1', revenueSharePct: 72 }], (k) => k, P, 'id'),
  ]
  it('hanya memakai komponen ECharts yang terdaftar', () => {
    for (const o of opts) for (const name of componentsUsedBy(o)) expect(Object.keys(ECHARTS_USED)).toContain(name)
  })
  it('ROC punya diagonal acak dan label AUC', () => {
    const s = series(opts[0])
    expect(s.map((x) => x.id)).toEqual(['roc', 'random'])
    expect((s[0] as unknown as { name: string }).name).toContain('0,800')
    expect(s[1].data).toEqual([[0, 0], [1, 1]])
  })
  it('bobot diurutkan menurut besarnya dan diwarnai menurut arah', () => {
    const o = buildWeightsOption([{ feature: 'orders', weight: -0.2 }, { feature: 'recency_days', weight: 1.5 }, { feature: 'revenue', weight: 0.5 }], P, 'en')
    const cats = (o as { yAxis: { data: string[] } }).yAxis.data
    expect(cats).toEqual(['Total orders', 'Total revenue', 'Days since last order']) // terbesar paling atas
    const colors = series(o)[0].data.map((d) => (d as { itemStyle: { color: string } }).itemStyle.color)
    expect(colors).toEqual([P.up, P.down, P.down])
  })
  it('silhouette menyorot k terpilih', () => {
    const colors = series(opts[3])[0].data.map((d) => (d as { itemStyle: { color: string } }).itemStyle.color)
    expect(colors).toEqual([P.basis, P.actual])
  })
})
