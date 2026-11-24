import { Box, Flex, Heading, Skeleton, Table, Text } from '@chakra-ui/react'
import { lazy, Suspense, useMemo, useState, type ComponentType } from 'react'
import type { EChartsCoreOption } from 'echarts/core'
import { buildTrendOption, describeTrend, paletteFromColors, TREND_COLOR_TOKENS, type TrendPointData } from '../lib/chart'
import { formatDecimal, formatPercent } from '../lib/format'
import type { Grain } from '../lib/url'
import { useChartColors } from '../lib/useChartColors'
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
  /** Total jendela (sudah terformat, mis. "£17,07M"); tidak ditampilkan bila kosong. */
  total?: string
  /** Hanya untuk tes: pemuat modul grafik. */
  loader?: Loader
}

const GRAIN_NOUN: Record<Grain, string> = { MONTH: 'bulan', QUARTER: 'kuartal', YEAR: 'tahun' }
const TOKENS = Object.values(TREND_COLOR_TOKENS)

export function TrendChart({ points, grain, compareLastYear, total, loader = defaultLoader }: Props) {
  const colors = useChartColors(TOKENS)
  const palette = useMemo(() => paletteFromColors(colors), [colors])
  const option = useMemo(() => buildTrendOption(points, { compareLastYear, palette, grain }), [points, compareLastYear, palette, grain])
  const label = useMemo(() => describeTrend(points, grain), [points, grain])
  // lazy() menyimpan promise yang gagal; buat ulang tiap percobaan supaya "Coba lagi" memuat ulang chunk.
  const [attempt, setAttempt] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const Canvas = useMemo(() => lazy(loader), [loader, attempt])
  const hasPartial = points.some((p) => p.isPartial)

  return (
    <Box>
      <Flex data-testid="trend-header" align="flex-start" justify="space-between" gap="2" wrap="wrap" mb="2">
        <Box>
          <Heading as="h2" fontSize="sm" fontWeight="normal" color="fg.muted">{`Revenue per ${GRAIN_NOUN[grain]}`}</Heading>
          {total && <Text fontSize="2xl" fontWeight="semibold" color="fg.default">{total}</Text>}
        </Box>
        <Flex as="ul" fontSize="xs" role="list" aria-label="Legenda grafik" gap="3.5" wrap="wrap" listStyleType="none" p="0" m="0">
          <LegendItem label="Revenue" swatch={{ bgGradient: 'to-b', gradientFrom: 'bar.from', gradientTo: 'bar.to' }} />
          {hasPartial && (
            <LegendItem label="Parsial" swatch={{ bg: 'partial.fill', borderWidth: '1px', borderStyle: 'dashed', borderColor: 'partial.stroke' }} />
          )}
          {points.length > 0 && (
            <LegendItem label="Rata-rata" swatch={{ h: '0', borderTopWidth: '2px', borderStyle: 'dashed', borderColor: 'avgline' }} />
          )}
          {compareLastYear && (
            <LegendItem label="Tahun lalu" swatch={{ bgGradient: 'to-b', gradientFrom: 'ly.from', gradientTo: 'ly.to' }} />
          )}
        </Flex>
      </Flex>
      <ErrorBoundary title="Gagal memuat grafik" onReset={() => setAttempt((a) => a + 1)}>
        <Suspense fallback={<Skeleton h="360px" />}>
          <Canvas option={option} ariaLabel={label} />
        </Suspense>
      </ErrorBoundary>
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

function LegendItem({ label, swatch }: { label: string; swatch: Record<string, string> }) {
  return (
    <Flex as="li" gap="2" align="center">
      <Box aria-hidden w="4" h="3" borderRadius="sm" {...swatch} />
      <Text fontSize="xs" color="fg.muted">{label}</Text>
    </Flex>
  )
}
