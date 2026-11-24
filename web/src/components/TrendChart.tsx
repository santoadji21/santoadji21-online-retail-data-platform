import { Box, Flex, Skeleton, Table, Text } from '@chakra-ui/react'
import { lazy, Suspense, useMemo, useState, type ComponentType } from 'react'
import type { EChartsCoreOption } from 'echarts/core'
import { buildTrendOption, describeTrend, type TrendPointData } from '../lib/chart'
import { formatDecimal, formatPercent } from '../lib/format'
import type { Grain } from '../lib/url'
import { ErrorBoundary } from './ErrorBoundary'

interface CanvasProps {
  option: EChartsCoreOption
  ariaLabel: string
}
type Loader = () => Promise<{ default: ComponentType<CanvasProps> }>

const defaultLoader: Loader = () => import('./TrendChartCanvas')

interface Props {
  points: readonly TrendPointData[]
  grain: Grain
  compareLastYear: boolean
  /** Hanya untuk tes: pemuat modul grafik. */
  loader?: Loader
}

export function TrendChart({ points, grain, compareLastYear, loader = defaultLoader }: Props) {
  const option = useMemo(() => buildTrendOption(points, { compareLastYear }), [points, compareLastYear])
  const label = useMemo(() => describeTrend(points, grain), [points, grain])
  // lazy() menyimpan promise yang gagal; buat ulang tiap percobaan supaya "Coba lagi" memuat ulang chunk.
  const [attempt, setAttempt] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const Canvas = useMemo(() => lazy(loader), [loader, attempt])
  const hasPartial = points.some((p) => p.isPartial)

  return (
    <Box>
      <ErrorBoundary title="Gagal memuat grafik" onReset={() => setAttempt((a) => a + 1)}>
        <Suspense fallback={<Skeleton h="360px" />}>
          <Canvas option={option} ariaLabel={label} />
        </Suspense>
      </ErrorBoundary>
      {hasPartial && (
        <Flex mt="2" gap="2" align="center">
          <Box
            aria-hidden
            w="4"
            h="3"
            bg="blue.600"
            opacity={0.45}
            borderWidth="1px"
            borderStyle="dashed"
            borderColor="blue.600"
          />
          <Text fontSize="sm" color="fg.muted">
            Batang pudar/putus-putus = periode parsial
          </Text>
        </Flex>
      )}
      <Box as="details" mt="3">
        <summary>Lihat data dalam tabel</summary>
        <Table.Root size="sm" aria-label="Data tren dalam tabel">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>Periode</Table.ColumnHeader>
              <Table.ColumnHeader>Revenue</Table.ColumnHeader>
              <Table.ColumnHeader>Order</Table.ColumnHeader>
              <Table.ColumnHeader>Pelanggan</Table.ColumnHeader>
              <Table.ColumnHeader>Parsial</Table.ColumnHeader>
              {compareLastYear && <Table.ColumnHeader>Tahun lalu</Table.ColumnHeader>}
              {compareLastYear && <Table.ColumnHeader>YoY</Table.ColumnHeader>}
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {points.map((p) => (
              <Table.Row key={p.period}>
                <Table.Cell>{p.period}</Table.Cell>
                <Table.Cell>{formatDecimal(p.revenue, { prefix: '£' })}</Table.Cell>
                <Table.Cell>{formatDecimal(String(p.orders), { decimals: 0 })}</Table.Cell>
                <Table.Cell>{formatDecimal(String(p.customers), { decimals: 0 })}</Table.Cell>
                <Table.Cell>{p.isPartial ? 'Ya' : 'Tidak'}</Table.Cell>
                {compareLastYear && (
                  <Table.Cell>{p.lastYearRevenue === null ? 'tidak tersedia' : formatDecimal(p.lastYearRevenue, { prefix: '£' })}</Table.Cell>
                )}
                {compareLastYear && <Table.Cell>{formatPercent(p.yoyPct)}</Table.Cell>}
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      </Box>
    </Box>
  )
}
