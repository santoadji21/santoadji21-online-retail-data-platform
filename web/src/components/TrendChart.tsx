import { Skeleton } from '@chakra-ui/react'
import { lazy, Suspense, useMemo } from 'react'
import { buildTrendOption, type TrendPointData } from '../lib/chart'

const Canvas = lazy(() => import('./TrendChartCanvas'))

export function TrendChart({ points, compareLastYear }: { points: readonly TrendPointData[]; compareLastYear: boolean }) {
  const option = useMemo(() => buildTrendOption(points, { compareLastYear }), [points, compareLastYear])
  return (
    <Suspense fallback={<Skeleton h="360px" />}>
      <Canvas option={option} />
    </Suspense>
  )
}
