import type { EChartsCoreOption } from 'echarts/core'
import type { SalesTrendQuery } from '../gql/generated'
import { formatDecimal, formatPercent } from './format'

export type TrendPointData = SalesTrendQuery['salesTrend'][number]

export interface TrendOptions {
  compareLastYear: boolean
}

const BAR = '#2b6cb0'
const LY = '#dd6b20'

/**
 * Catatan presisi: ECharts hanya menerima angka untuk posisi batang/garis, jadi string Decimal
 * dikonversi ke Number HANYA untuk plotting. Semua teks (tooltip, label) memakai string asli
 * lewat formatDecimal; tidak ada penjumlahan atau perhitungan YoY di sini.
 */
export function buildTrendOption(points: readonly TrendPointData[], opts: TrendOptions): EChartsCoreOption {
  const series: Record<string, unknown>[] = [
    {
      name: 'Revenue',
      type: 'bar',
      data: points.map((p) =>
        p.isPartial
          ? {
              value: Number(p.revenue),
              itemStyle: { color: BAR, opacity: 0.45, borderColor: BAR, borderType: 'dashed', borderWidth: 1 },
            }
          : { value: Number(p.revenue) },
      ),
      itemStyle: { color: BAR },
    },
  ]
  if (opts.compareLastYear) {
    series.push({
      name: 'Tahun lalu',
      type: 'line',
      connectNulls: false, // null = celah, bukan nol
      data: points.map((p) => (p.lastYearRevenue === null ? null : Number(p.lastYearRevenue))),
      itemStyle: { color: LY },
      lineStyle: { color: LY },
    })
  }
  return {
    animation: false,
    grid: { left: 16, right: 16, top: 32, bottom: 8, containLabel: true },
    legend: { top: 0 },
    tooltip: {
      trigger: 'axis',
      confine: true,
      formatter: (params: unknown) => {
        const first = (Array.isArray(params) ? params[0] : params) as { dataIndex: number }
        const p = points[first.dataIndex]
        return p ? trendTooltip(p, opts.compareLastYear) : ''
      },
    },
    xAxis: { type: 'category', data: points.map((p) => p.period) },
    yAxis: { type: 'value' },
    series,
  }
}

/** Teks tooltip (HTML aman: hanya angka terformat dan label tetap). */
export function trendTooltip(p: TrendPointData, compareLastYear: boolean): string {
  const lines = [`<b>${p.period}</b>`, `Revenue: ${formatDecimal(p.revenue, { prefix: '£' })}`]
  if (compareLastYear) {
    lines.push(
      `Tahun lalu: ${p.lastYearRevenue === null ? 'tidak tersedia' : formatDecimal(p.lastYearRevenue, { prefix: '£' })}`,
      `YoY: ${formatPercent(p.yoyPct)}`,
    )
  }
  if (p.isPartial) lines.push('<i>Periode parsial</i>')
  return lines.join('<br/>')
}
