import * as echarts from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import type { EChartsCoreOption } from 'echarts/core'
import { useEffect, useRef } from 'react'
import { ECHARTS_USED } from '../lib/echartsRegistry'

echarts.use([...Object.values(ECHARTS_USED), CanvasRenderer])

/** Pembungkus tipis ECharts (di-lazy-load; tidak dirender di jsdom, tes memock modul ini). */
export default function TrendChartCanvas({ option, ariaLabel, height = 480 }: { option: EChartsCoreOption; ariaLabel: string; height?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const chart = useRef<echarts.ECharts | null>(null)

  useEffect(() => {
    if (!ref.current) return
    const c = echarts.init(ref.current)
    chart.current = c
    const ro = new ResizeObserver(() => c.resize())
    ro.observe(ref.current)
    return () => {
      ro.disconnect()
      c.dispose()
      chart.current = null
    }
  }, [])

  useEffect(() => {
    chart.current?.setOption(option, true)
  }, [option])

  return <div ref={ref} style={{ width: '100%', height }} role="img" aria-label={ariaLabel} />
}
