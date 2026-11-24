import { Box, Flex, Text } from '@chakra-ui/react'
import { useMemo } from 'react'
import { useForecastBasisQuery, useYearForecastQuery } from '../../gql/hooks'
import { useLocale, useT } from '../../i18n'
import { formatDecimal } from '../../lib/format'
import { buildForecastOption, INSIGHT_COLOR_TOKENS, insightPaletteFromColors, signedPct } from '../../lib/analyticsChart'
import { useChartColors } from '../../lib/useChartColors'
import { AnalyticsCard } from './AnalyticsCard'
import { AnalyticsChart } from './AnalyticsChart'

const TOKENS = Object.values(INSIGHT_COLOR_TOKENS)

const addDays = (iso: string, n: number): string => {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

function Stat({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <Box minW="0">
      <Text fontSize="xs" color="fg.muted">{label}</Text>
      <Text data-testid={testId} fontSize="xl" fontWeight="semibold" color="fg.default" overflowWrap="anywhere">{value}</Text>
    </Box>
  )
}

export function ForecastCard() {
  const t = useT()
  const lang = useLocale()
  const q = useYearForecastQuery()
  const f = q.data?.yearForecast ?? null
  const first = f?.points[0]?.weekStart ?? null
  const last = f?.points.length ? f.points[f.points.length - 1].weekStart : null
  // Garis tahun basis: opsional (dari salesTrend); galatnya tidak menggagalkan kartu.
  const basisQ = useForecastBasisQuery(first, last ? addDays(last, 6) : null)
  const basis = useMemo(() => {
    const m = new Map<number, string>()
    if (!f) return m
    for (const r of basisQ.data?.salesTrend ?? []) {
      const mm = /^(\d+)-W(\d+)$/.exec(r.period)
      if (mm && Number(mm[1]) === f.year && r.lastYearRevenue != null) m.set(Number(mm[2]), r.lastYearRevenue)
    }
    return m
  }, [f, basisQ.data])
  const colors = useChartColors(TOKENS)
  const palette = useMemo(() => insightPaletteFromColors(colors), [colors])
  const option = useMemo(() => (f ? buildForecastOption(f.points, { basis, palette, lang }) : null), [f, basis, palette, lang])
  const money = (v: string) => formatDecimal(v, { prefix: '£', decimals: 0 })

  return (
    <AnalyticsCard
      testId="analytics-forecast"
      title={t('analytics.fc.title')}
      sub={f ? t('analytics.fc.sub', { year: f.year, basis: f.basisYear }) : undefined}
      isLoading={q.isPending}
      error={q.error}
      onRetry={() => void q.refetch()}
      isNull={!f}
    >
      {f && option && (
        <>
          <Text data-testid="forecast-estimate-label" alignSelf="flex-start" px="3" py="1" borderRadius="pill" bg="accent.subtle" color="accent.fg" fontSize="xs" fontWeight="semibold">
            {t('analytics.fc.estimateLabel')}
          </Text>
          <Flex gap="6" wrap="wrap">
            <Stat testId="forecast-actual" label={t('analytics.fc.actualToDate', { n: f.weeksObserved })} value={money(f.actualToDate)} />
            <Stat testId="forecast-projected" label={t('analytics.fc.projectedTotal')} value={money(f.projectedTotal)} />
            <Stat testId="forecast-range" label={t('analytics.fc.range')} value={`${money(f.low)} – ${money(f.high)}`} />
            <Stat testId="forecast-growth" label={t('analytics.fc.growth', { basis: f.basisYear })} value={signedPct((f.growthRatio - 1) * 100, lang)} />
          </Flex>
          <AnalyticsChart option={option} ariaLabel={t('analytics.fc.chartLabel')} height={320} />
        </>
      )}
    </AnalyticsCard>
  )
}
