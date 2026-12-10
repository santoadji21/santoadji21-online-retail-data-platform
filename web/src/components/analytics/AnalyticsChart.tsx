import { Skeleton } from '@chakra-ui/react'
import { lazy, Suspense, useMemo, useState, type ComponentType } from 'react'
import type { EChartsCoreOption } from 'echarts/core'
import { useT } from '../../i18n'
import { ErrorBoundary } from '../ErrorBoundary'

interface CanvasProps {
  option: EChartsCoreOption
  ariaLabel: string
  height?: number
}
type Loader = () => Promise<{ default: ComponentType<CanvasProps> }>

const defaultLoader: Loader = () => import('../TrendChartCanvas')

/** Kanvas ECharts yang dimuat saat dibutuhkan (lazy), dengan skeleton dan pembatas galat. Tombol Coba lagi memuat ulang chunk-nya. */
export function AnalyticsChart({ option, ariaLabel, height = 320, loader = defaultLoader }: CanvasProps & { loader?: Loader }) {
  const t = useT()
  const [attempt, setAttempt] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const Canvas = useMemo(() => lazy(loader), [loader, attempt])
  return (
    <ErrorBoundary title={t('trend.loadError')} onReset={() => setAttempt((a) => a + 1)}>
      <Suspense fallback={<Skeleton h={`${height}px`} />}>
        <Canvas option={option} ariaLabel={ariaLabel} height={height} />
      </Suspense>
    </ErrorBoundary>
  )
}
