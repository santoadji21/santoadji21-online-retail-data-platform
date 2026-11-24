import { BarChart, LineChart } from 'echarts/charts'
import { GridComponent, LegendComponent, MarkAreaComponent, MarkLineComponent, MarkPointComponent, TooltipComponent } from 'echarts/components'
import { LegacyGridContainLabel } from 'echarts/features'
import type { EChartsCoreOption } from 'echarts/core'

/** Komponen ECharts yang didaftarkan (tree-shaking). Kunci opsi yang tidak terdaftar diabaikan diam-diam oleh ECharts. */
export const ECHARTS_USED = { BarChart, LineChart, GridComponent, LegendComponent, TooltipComponent, MarkLineComponent, MarkPointComponent, MarkAreaComponent, LegacyGridContainLabel }

/** Kunci opsi tingkat atas dan kunci per-seri -> nama komponen yang wajib terdaftar. */
const TOP_LEVEL: Record<string, string> = {
  grid: 'GridComponent',
  tooltip: 'TooltipComponent',
  legend: 'LegendComponent',
  title: 'TitleComponent',
  dataZoom: 'DataZoomComponent',
  visualMap: 'VisualMapComponent',
  axisPointer: 'AxisPointerComponent',
  toolbox: 'ToolboxComponent',
}
const SERIES_LEVEL: Record<string, string> = {
  markLine: 'MarkLineComponent',
  markPoint: 'MarkPointComponent',
  markArea: 'MarkAreaComponent',
}
const SERIES_TYPE: Record<string, string> = { bar: 'BarChart', line: 'LineChart', pie: 'PieChart', scatter: 'ScatterChart' }

/** Nama komponen/seri yang dipakai sebuah opsi (dijalankan di tes, bukan saat runtime). */
export function componentsUsedBy(option: EChartsCoreOption): Set<string> {
  const o = option as Record<string, unknown>
  const used = new Set<string>()
  for (const [k, name] of Object.entries(TOP_LEVEL)) if (o[k] !== undefined) used.add(name)
  if ((o.grid as { containLabel?: boolean } | undefined)?.containLabel) used.add('LegacyGridContainLabel')
  const series = (Array.isArray(o.series) ? o.series : o.series ? [o.series] : []) as Record<string, unknown>[]
  for (const s of series) {
    if (typeof s.type === 'string' && SERIES_TYPE[s.type]) used.add(SERIES_TYPE[s.type])
    for (const [k, name] of Object.entries(SERIES_LEVEL)) if (s[k] !== undefined) used.add(name)
  }
  return used
}
