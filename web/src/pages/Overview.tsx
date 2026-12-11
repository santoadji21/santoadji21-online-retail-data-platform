import { Box, Flex, Heading, Progress, Stack, Text, type FlexProps } from '@chakra-ui/react'
import { useState, type ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { StickyBar } from '../app/StickyBar'
import { QueryState } from '../components/QueryState'
import { TrendChart } from '../components/TrendChart'
import { ExportMenu } from '../components/export/ExportMenu'
import { CountryList, visibleCountryRows } from '../components/overview/CountryList'
import { FilterBarV4 } from '../components/overview/FilterBarV4'
import { HexMap } from '../components/overview/HexMap'
import { RfmMenu } from '../components/overview/RfmMenu'
import { PartialNote } from '../components/PartialNote'
import { KpiCardsV4 } from '../components/overview/KpiCardsV4'
import { RfmDonut } from '../components/overview/RfmDonut'
import { RfmSummaryPanel, RfmSummaryTotals } from '../components/overview/RfmSummaryPanel'
import { summarizeProducts, topProductRows, TopProducts } from '../components/overview/TopProducts'
import { useCountrySummaryQuery, useKpisQuery, useRfmSegmentsQuery, useSalesTrendQuery, useTopProductsQuery } from '../gql/hooks'
import { useLocale, useT } from '../i18n'
import { overviewCountriesTable } from '../lib/export/adapters/overviewCountries'
import { overviewProductsTable } from '../lib/export/adapters/overviewProducts'
import { formatCompactDecimal } from '../lib/format'
import { centsToDecimal, toCents } from '../lib/money'
import { RFM_SEGMENTS } from '../lib/rfm'
import { useFiltersStore } from '../state/filters'

// Batas data dokumentasi (CLAUDE.md); dipakai sebelum KPI pertama tiba agar filter bar tetap bisa dirender.
const DATA_FROM = '2009-12-01'
const DATA_TO = '2011-12-09'

function Card({ children, ...rest }: { children: ReactNode } & FlexProps) {
  return (
    <Flex direction="column" gap="3" p="5" bg="bg.panel" borderRadius="card" boxShadow="card" minW="0" {...rest}>
      {children}
    </Flex>
  )
}

function CardTitle({ children, sub }: { children: ReactNode; sub?: string }) {
  return (
    <Box>
      <Heading as="h2" fontSize="lg" fontWeight="semibold" color="fg.default">{children}</Heading>
      {sub && <Text fontSize="13px" color="fg.muted">{sub}</Text>}
    </Box>
  )
}

export function Overview() {
  const t = useT()
  const lang = useLocale()
  const { from, to, grain, countries, compareLastYear } = useFiltersStore(
    useShallow((s) => ({ from: s.from, to: s.to, grain: s.grain, countries: s.countries, compareLastYear: s.compareLastYear })),
  )
  const [activeSegments, setActiveSegments] = useState<ReadonlySet<string>>(() => new Set(RFM_SEGMENTS.map((s) => s.name)))
  const toggleSegment = (name: string) =>
    setActiveSegments((prev) => {
      const next = new Set(prev)
      if (!next.delete(name)) next.add(name)
      return next
    })
  const resetSegments = () => setActiveSegments(new Set(RFM_SEGMENTS.map((s) => s.name)))

  const range = { ...(from ? { from } : {}), ...(to ? { to } : {}) }
  const filter = { ...range, ...(countries.length ? { countries } : {}) }
  const kpis = useKpisQuery({ filter })
  const trend = useSalesTrendQuery({ filter, grain, compareLastYear })
  // countrySummary mengabaikan negara terpilih: hanya rentang tanggal; negara hanya disorot di daftar.
  const countryQ = useCountrySummaryQuery({ filter: range })
  const products = useTopProductsQuery({ filter, first: 8 })
  const rfm = useRfmSegmentsQuery()

  const all = [kpis, trend, countryQ, products]
  const busy = all.some((q) => q.isFetching)
  const stale = all.some((q) => q.isPlaceholderData)

  const countryRows = countryQ.data?.countrySummary ?? []
  const countryOptions = countryRows.map((r) => r.country)
  const championsRow = rfm.data?.rfmSegments.segments.find((s) => s.segment === 'Champions')
  const championsShare = championsRow ? { pct: championsRow.revenueSharePct } : null
  const totalCents = countryRows.reduce((sum, r) => sum + toCents(r.revenue), 0n)
  const mapTotal = formatCompactDecimal(centsToDecimal(totalCents), { prefix: '£' })

  const productsSummary = summarizeProducts(products.data?.topProducts ?? [])

  const dataFrom = kpis.data?.kpis.dataFrom ?? DATA_FROM
  const dataTo = kpis.data?.kpis.dataTo ?? DATA_TO

  const exportCtx = { lang, from, to, countries, dataFrom: kpis.data?.kpis.dataFrom, dataTo: kpis.data?.kpis.dataTo }

  const retry = (q: { refetch: () => Promise<unknown> }) => () => void q.refetch()

  return (
    <Stack gap="4">
      <Box>
        <Heading as="h1" size="lg">{t('layout.navOverview')}</Heading>
        <Text color="fg.muted">{t('overview.subtitle')}</Text>
      </Box>
      <StickyBar testId="overview-sticky">
      <Box position="relative">
        <FilterBarV4
          min={dataFrom}
          max={dataTo}
          countryOptions={countryOptions}
          onResetSegments={resetSegments}
        />
        {/* Overlay: tidak memakai ruang tata letak saat idle. */}
        {busy && (
          <Progress.Root data-testid="busy-progress" value={null} size="xs" aria-label={t('overview.loadingUpdate')} position="absolute" top="-2" left="0" right="0">
            <Progress.Track><Progress.Range /></Progress.Track>
          </Progress.Root>
        )}
        <Text
          role="status"
          data-testid="stale-status"
          fontSize="sm"
          color="fg.muted"
          style={stale ? { marginTop: 8 } : { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}
        >
          {stale ? t('overview.stale') : ''}
        </Text>
      </Box>
      </StickyBar>
      <Stack gap="4" data-testid="overview-content" aria-busy={busy} opacity={stale ? 0.6 : 1} transition="opacity 0.15s">
        {/* KPI di baris sendiri, lebar penuh, di atas; ruang di bawahnya untuk grafik tren. */}
        <Box data-testid="kpi-row">
          <QueryState isLoading={kpis.isPending} error={kpis.error} isEmpty={kpis.data?.kpis.orders === 0} onRetry={retry(kpis)}>
            {kpis.data && <KpiCardsV4 kpis={kpis.data.kpis} championsShare={championsShare} />}
          </QueryState>
        </Box>

        <Flex gap="4" wrap="wrap" align="stretch">
          <Card flex="3 1 520px" minW="0">
            <QueryState isLoading={trend.isPending} error={trend.error} isEmpty={trend.data?.salesTrend.length === 0} onRetry={retry(trend)}>
              {trend.data && (
                <TrendChart
                  points={trend.data.salesTrend}
                  grain={trend.data.request.grain}
                  compareLastYear={trend.data.request.compareLastYear}
                  total={kpis.data ? formatCompactDecimal(kpis.data.kpis.revenue, { prefix: '£' }) : undefined}
                  exportCtx={exportCtx}
                />
              )}
            </QueryState>
            {/* Catatan parsial menempel pada kartu tren, tempat legenda "Parsial" berada. */}
            <PartialNote
              from={dataFrom}
              to={dataTo}
              partialPeriods={(trend.data?.salesTrend ?? []).filter((p) => p.isPartial).map((p) => p.period)}
              compareLastYear={compareLastYear}
            />
          </Card>
          <Card flex="1 1 300px">
            <Flex align="flex-start" justify="space-between" gap="3" wrap="wrap">
              <CardTitle>{t('overview.rfmCustomers')}</CardTitle>
              <RfmMenu active={activeSegments} onToggle={toggleSegment} align="right" />
            </Flex>
            <QueryState isLoading={rfm.isPending} error={rfm.error} isEmpty={rfm.data?.rfmSegments.segments.length === 0} onRetry={retry(rfm)}>
              {rfm.data && <RfmDonut rfm={rfm.data.rfmSegments} active={activeSegments} />}
            </QueryState>
          </Card>
        </Flex>

        <Flex gap="4" wrap="wrap" align="stretch">
          <Card flex="1 1 320px">
            <Flex justify="space-between" align="flex-start" gap="3" wrap="wrap">
              <CardTitle sub={t('overview.countrySub')}>{t('overview.countryTitle')}</CardTitle>
              <ExportMenu
                disabled={countryRows.length === 0}
                getTable={() => overviewCountriesTable(visibleCountryRows(countryRows, countries), exportCtx)}
              />
            </Flex>
            <QueryState isLoading={countryQ.isPending} error={countryQ.error} isEmpty={countryRows.length === 0 && !!countryQ.data} onRetry={retry(countryQ)}>
              {countryQ.data && <CountryList rows={countryRows} selected={countries} />}
            </QueryState>
          </Card>
          <Card flex="1 1 320px">
            <Flex data-testid="products-header" justify="space-between" align="flex-end" gap="2" wrap="wrap">
              <CardTitle sub={t('overview.productsSub')}>{t('overview.productsTitle')}</CardTitle>
              <Flex align="flex-end" gap="3" wrap="wrap">
                <ExportMenu
                  disabled={!products.data || products.data.topProducts.length === 0}
                  getTable={() => (products.data ? overviewProductsTable(topProductRows(products.data.topProducts), exportCtx) : null)}
                />
                {productsSummary && (
                  <Box textAlign="right">
                    <Text fontSize="xl" fontWeight="semibold">{productsSummary.totalText}</Text>
                    <Text fontSize="xs" color="fg.muted">{t.n('overview.productsTotal', productsSummary.count)}</Text>
                  </Box>
                )}
              </Flex>
            </Flex>
            <QueryState isLoading={products.isPending} error={products.error} isEmpty={products.data?.topProducts.length === 0} onRetry={retry(products)}>
              {products.data && <TopProducts rows={products.data.topProducts} filter={range} />}
            </QueryState>
          </Card>
        </Flex>

        <Stack gap="4" data-testid="row-3">
          <Card data-testid="segment-card">
            <Flex justify="space-between" align="flex-start" gap="3" wrap="wrap">
              <CardTitle sub={t('overview.segmentSub')}>{t('overview.segmentTitle')}</CardTitle>
              {rfm.data && rfm.data.rfmSegments.segments.length > 0 && <RfmSummaryTotals rfm={rfm.data.rfmSegments} />}
            </Flex>
            <QueryState isLoading={rfm.isPending} error={rfm.error} isEmpty={rfm.data?.rfmSegments.segments.length === 0} onRetry={retry(rfm)}>
              {rfm.data && <RfmSummaryPanel rfm={rfm.data.rfmSegments} active={activeSegments} />}
            </QueryState>
          </Card>
          <Card data-testid="map-card">
            <Flex justify="space-between" align="flex-start" gap="3" wrap="wrap">
              <CardTitle sub={t('overview.mapSub')}>{t('overview.mapTitle')}</CardTitle>
              {countryQ.data && countryRows.length > 0 && (
                <Box textAlign="right">
                  <Text fontSize="2xl" fontWeight="semibold" lineHeight="1.1">{mapTotal}</Text>
                  <Text fontSize="xs" color="fg.muted">{t('overview.mapTotalLabel')}</Text>
                </Box>
              )}
            </Flex>
            <QueryState isLoading={countryQ.isPending} error={countryQ.error} isEmpty={countryRows.length === 0 && !!countryQ.data} onRetry={retry(countryQ)}>
              {countryQ.data && <HexMap rows={countryRows.map((r) => ({ country: r.country, revenue: r.revenue }))} />}
            </QueryState>
          </Card>
        </Stack>
      </Stack>
    </Stack>
  )
}
