import { Box, Button, chakra, Flex, Heading, Skeleton, Table, Text } from '@chakra-ui/react'
import { lazy, Suspense, useMemo, useState, type ComponentType } from 'react'
import type { EChartsCoreOption } from 'echarts/core'
import { buildTrendOption, describeTrend, paletteFromColors, TREND_COLOR_TOKENS, type LegendKey, type TrendPointData } from '../lib/chart'
import { formatDecimal, formatPercent } from '../lib/format'
import { useLocale, useT } from '../i18n'
import type { Grain } from '../lib/url'
import { useChartColors } from '../lib/useChartColors'
import { trendTable } from '../lib/export/adapters/trend'
import type { ExportContext } from '../lib/export/adapters/common'
import { ErrorBoundary } from './ErrorBoundary'
import { ExportMenu } from './export/ExportMenu'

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
  /** Konteks ekspor (filter dan rentang data). Bila diberikan, tombol Ekspor tampil di header. */
  exportCtx?: Omit<ExportContext, 'lang'>
  /** Hanya untuk tes: pemuat modul grafik. */
  loader?: Loader
}

const TOKENS = Object.values(TREND_COLOR_TOKENS)

export function TrendChart({ points, grain, compareLastYear, total, exportCtx, loader = defaultLoader }: Props) {
  const t = useT()
  const lang = useLocale()
  const colors = useChartColors(TOKENS)
  const palette = useMemo(() => paletteFromColors(colors), [colors])
  const [hidden, setHidden] = useState<ReadonlySet<LegendKey>>(() => new Set())
  const toggle = (k: LegendKey) => setHidden((prev) => { const n = new Set(prev); if (!n.delete(k)) n.add(k); return n })
  const option = useMemo(() => buildTrendOption(points, { compareLastYear, palette, grain, lang, hidden }), [points, compareLastYear, palette, grain, lang, hidden])
  const label = useMemo(() => describeTrend(points, grain, lang), [points, grain, lang])
  // lazy() menyimpan promise yang gagal; buat ulang tiap percobaan supaya "Coba lagi" memuat ulang chunk.
  const [attempt, setAttempt] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const Canvas = useMemo(() => lazy(loader), [loader, attempt])
  const hasPartial = points.some((p) => p.isPartial)
  const [view, setView] = useState<'chart' | 'table'>('chart')

  return (
    <Flex data-testid="trend-root" direction="column" flex="1" minH="0">
      <Flex data-testid="trend-header" align="flex-start" justify="space-between" gap="2" wrap="wrap" mb="2">
        <Box>
          <Heading as="h2" fontSize="sm" fontWeight="normal" color="fg.muted">{t('trend.captionPer', { noun: t(`trend.noun.${grain}`) })}</Heading>
          {total && <Text fontSize="2xl" fontWeight="semibold" color="fg.default">{total}</Text>}
        </Box>
        <Flex as="ul" fontSize="xs" role="list" aria-label={t('trend.legendLabel')} gap="3.5" wrap="wrap" listStyleType="none" p="0" m="0">
          <LegendItem label={t('trend.revenue')} off={hidden.has('revenue')} onToggle={() => toggle('revenue')} swatch={{ bgGradient: 'to-b', gradientFrom: 'bar.from', gradientTo: 'bar.to' }} />
          {hasPartial && (
            <LegendItem label={t('trend.partial')} off={hidden.has('partial')} onToggle={() => toggle('partial')} swatch={{ bg: 'partial.fill' }} />
          )}
          {points.length > 0 && (
            <LegendItem label={t('trend.avg')} off={hidden.has('avg')} onToggle={() => toggle('avg')} swatch={{ h: '0', borderTopWidth: '2px', borderStyle: 'dashed', borderColor: 'avgline' }} />
          )}
          {compareLastYear && (
            <LegendItem label={t('trend.lastYear')} off={hidden.has('lastYear')} onToggle={() => toggle('lastYear')} swatch={{ bgGradient: 'to-b', gradientFrom: 'ly.from', gradientTo: 'ly.to' }} />
          )}
        </Flex>
        <Flex align="center" gap="3" wrap="wrap">
        {exportCtx && (
          <ExportMenu disabled={points.length === 0} getTable={() => trendTable(points, { ...exportCtx, lang, grain, compareLastYear })} />
        )}
        <Flex role="group" aria-label={t('trend.viewGroup')} gap="0.5" p="1" bg="bg.subtle" borderRadius="pill">
          {(['chart', 'table'] as const).map((v) => (
            <Button
              key={v}
              data-view={v}
              size="xs"
              h="7"
              w="9"
              minW="9"
              px="0"
              borderRadius="pill"
              variant="ghost"
              aria-pressed={view === v}
              aria-label={t(v === 'chart' ? 'trend.viewChart' : 'trend.viewTable')}
              title={t(v === 'chart' ? 'trend.viewChart' : 'trend.viewTable')}
              bg={view === v ? 'blue.subtle' : 'transparent'}
              color={view === v ? 'blue.fg' : 'fg.muted'}
              onClick={() => setView(v)}
            >
              <ViewIcon kind={v} />
            </Button>
          ))}
        </Flex>
        </Flex>
      </Flex>
      {view === 'chart' ? (
      <ErrorBoundary title={t('trend.loadError')} onReset={() => setAttempt((a) => a + 1)}>
        <Suspense fallback={<Skeleton h="480px" />}>
          <Canvas option={option} ariaLabel={label} />
        </Suspense>
      </ErrorBoundary>
      ) : (
      <Box data-testid="trend-table-box" position="relative" flex="1" minH="480px">
      {/* Area gulir diletakkan absolut: isinya tidak ikut menentukan tinggi kartu; tinggi = sisa ruang kartu (minimal 480 px). */}
      <Box data-testid="trend-table-scroll" position="absolute" inset="0" overflow="auto" tabIndex={0} role="region" aria-label={t('trend.tableLabel')} borderRadius="chip" _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '2px' }}>
        <Table.Root size="sm" aria-label={t('trend.tableLabel')} data-striped bg="transparent" css={{ '& thead tr, & tbody tr': { background: 'transparent' }, '& tbody tr:nth-of-type(even) > td': { background: 'var(--chakra-colors-bg-subtle)' } }}>
          <Table.Header css={{ '& th': { position: 'sticky', top: 0, zIndex: 1, background: 'var(--chakra-colors-bg-panel)' } }}>
            <Table.Row>
              <Table.ColumnHeader>{t('trend.colPeriod')}</Table.ColumnHeader>
              <Table.ColumnHeader fontWeight="bold">{t('trend.revenue')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('trend.colOrders')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('trend.colCustomers')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('trend.partial')}</Table.ColumnHeader>
              {compareLastYear && <Table.ColumnHeader>{t('trend.lastYear')}</Table.ColumnHeader>}
              {compareLastYear && <Table.ColumnHeader>YoY</Table.ColumnHeader>}
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {points.map((p) => (
              <Table.Row key={p.period}>
                <Table.Cell>{p.period}</Table.Cell>
                <Table.Cell data-col="revenue" fontWeight="bold">{formatDecimal(p.revenue, { prefix: '£' })}</Table.Cell>
                <Table.Cell>{formatDecimal(String(p.orders), { decimals: 0 })}</Table.Cell>
                <Table.Cell>{formatDecimal(String(p.customers), { decimals: 0 })}</Table.Cell>
                <Table.Cell>{p.isPartial ? t('trend.yes') : t('trend.no')}</Table.Cell>
                {compareLastYear && (
                  <Table.Cell>{p.lastYearRevenue === null ? t('trend.na') : formatDecimal(p.lastYearRevenue, { prefix: '£' })}</Table.Cell>
                )}
                {compareLastYear && <Table.Cell>{formatPercent(p.yoyPct)}</Table.Cell>}
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      </Box>
      </Box>
      )}
    </Flex>
  )
}

/** Ikon SVG inline (tanpa pustaka ikon): batang untuk grafik, kisi untuk tabel; mengikuti warna teks tombol. */
function ViewIcon({ kind }: { kind: 'chart' | 'table' }) {
  return (
    <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {kind === 'chart' ? (
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
      ) : (
        <>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M3 10h18M3 15h18M9 4v16" />
        </>
      )}
    </svg>
  )
}

function LegendItem({ label, swatch, off, onToggle }: { label: string; swatch: Record<string, string>; off: boolean; onToggle: () => void }) {
  return (
    <Flex as="li" align="center">
      <chakra.button
        type="button"
        data-legend-item
        aria-pressed={!off}
        onClick={onToggle}
        display="inline-flex"
        alignItems="center"
        gap="2"
        px="1.5"
        py="0.5"
        borderRadius="chip"
        cursor="pointer"
        opacity={off ? 0.45 : 1}
        transitionProperty="opacity, background-color"
        transitionDuration="faster"
        _hover={{ bg: 'bg.subtle' }}
        _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '1px' }}
        _motionReduce={{ transition: 'none' }}
      >
        <Box aria-hidden w="4" h="3" borderRadius="sm" {...swatch} />
        <Text fontSize="xs" color="fg.muted" textDecoration={off ? 'line-through' : 'none'}>{label}</Text>
      </chakra.button>
    </Flex>
  )
}
