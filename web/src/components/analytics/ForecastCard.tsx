import { Box, Flex, Text } from '@chakra-ui/react'
import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useForecastBasisQuery, useYearForecastQuery } from '../../gql/hooks'
import { useLocale, useT } from '../../i18n'
import { formatDecimal } from '../../lib/format'
import { fitSummary } from '../../lib/forecastFit'
import { buildFitOption, buildForecastOption, INSIGHT_COLOR_TOKENS, insightPaletteFromColors, signedPct } from '../../lib/analyticsChart'
import { useChartColors } from '../../lib/useChartColors'
import { AnalyticsCard } from './AnalyticsCard'
import { AnalyticsChart } from './AnalyticsChart'
import { Segmented } from './Segmented'
import { dirOf, TrendIcon } from './TrendIcon'

const TOKENS = Object.values(INSIGHT_COLOR_TOKENS)

const addDays = (iso: string, n: number): string => {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

type Tone = 'up' | 'down' | 'flat' | 'neutral'

function Tile({ label, value, testId, icon, tone = 'neutral', border }: { label: string; value: string; testId: string; icon: ReactNode; tone?: Tone; border: { l?: boolean; t?: boolean } }) {
  const color = tone === 'up' ? 'delta.up.fg' : tone === 'down' ? 'delta.down.fg' : 'fg.default'
  return (
    <Box position="relative" minW="0" px="5" py="4" borderColor="grid.line" borderLeftWidth={border.l ? '1px' : '0'} borderTopWidth={border.t ? '1px' : '0'}>
      <Text fontSize="sm" color="fg.muted" pr="10">{label}</Text>
      <Text data-testid={testId} mt="1" fontSize={{ base: 'xl', md: '2xl' }} fontWeight="semibold" letterSpacing="-0.02em" lineHeight="1.2" color={color} overflowWrap="anywhere" style={{ fontVariantNumeric: 'tabular-nums' }}>{value}</Text>
      <Flex aria-hidden="true" position="absolute" top="4" right="4" w="9" h="9" borderRadius="full" align="center" justify="center" bg="accent.subtle" color="accent.fg" borderWidth="1px" borderColor="grid.line">{icon}</Flex>
    </Box>
  )
}

interface LegendItem { label: string; color: string }
function Legend({ items }: { items: LegendItem[] }) {
  return (
    <Flex as="ul" role="list" data-testid="forecast-legend" gap="4" wrap="wrap" listStyleType="none" p="0" m="0" fontSize="xs" color="fg.muted">
      {items.map((i) => (
        <Flex as="li" key={i.label} align="center" gap="2">
          <Box as="span" aria-hidden="true" w="2.5" h="2.5" borderRadius="full" bg={i.color} />
          {i.label}
        </Flex>
      ))}
    </Flex>
  )
}

const ico = { width: 18, height: 18, viewBox: '0 0 18 18', fill: 'none', 'aria-hidden': true } as const
const st = { stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
const IconCheck = () => <svg {...ico}><rect x="3" y="4" width="12" height="11" rx="2" {...st} /><path d="M3 7.5h12M6.5 3v2.5M11.5 3v2.5M6.5 11l1.7 1.7L11.5 9.5" {...st} /></svg>
const IconRange = () => <svg {...ico}><path d="M9 3v12M5.5 5.5 9 3l3.5 2.5M5.5 12.5 9 15l3.5-2.5" {...st} /></svg>
const IconAvg = () => <svg {...ico}><path d="M3 5h12M3 9h12M3 13h12" {...st} strokeDasharray="2 3" /></svg>

function Stat({ label, value, testId, sub }: { label: string; value: string; testId: string; sub?: ReactNode }) {
  return (
    <Box minW="0">
      <Text fontSize="sm" color="fg.muted">{label}</Text>
      <Text data-testid={testId} fontSize={{ base: '2xl', md: '3xl' }} fontWeight="semibold" letterSpacing="-0.02em" lineHeight="1.15" color="fg.default" overflowWrap="anywhere" style={{ fontVariantNumeric: 'tabular-nums' }}>{value}</Text>
      {sub}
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
  const [mode, setMode] = useState<'weekly' | 'cumulative'>('weekly')
  const option = useMemo(() => (f ? buildForecastOption(f.points, { basis, palette, lang, mode, basisYear: f.basisYear }) : null), [f, basis, palette, lang, mode])
  const fit = useMemo(() => (f ? fitSummary(f.points, basis, f.growthRatio) : null), [f, basis])
  const fitOption = useMemo(() => (fit && fit.rows.length ? buildFitOption(fit.rows, { palette, lang }) : null), [fit, palette, lang])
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
      glyph="forecast"
    >
      {f && option && (
        <>
          <Flex justify="space-between" align="center" gap="3" wrap="wrap">
            <Text data-testid="forecast-estimate-label" px="3" py="1" borderRadius="pill" bg="accent.subtle" color="accent.fg" fontSize="xs" fontWeight="semibold">
              {t('analytics.fc.estimateLabel')}
            </Text>
            <Segmented track="subtle"
              testId="forecast-view"
              label={t('analytics.fc.view')}
              value={mode}
              onChange={setMode}
              options={[{ value: 'weekly', label: t('analytics.fc.viewWeekly') }, { value: 'cumulative', label: t('analytics.fc.viewCumulative') }]}
            />
          </Flex>
          <Flex align="center" gap="4" wrap="wrap">
            <Stat testId="forecast-projected" label={t('analytics.fc.projectedTotal')} value={money(f.projectedTotal)} />
            <Flex direction="column" gap="0.5">
              <Flex align="center" gap="2">
                <TrendIcon dir={dirOf(String(f.growthRatio - 1))} size={24} />
                <Text fontSize="lg" fontWeight="semibold" color={f.growthRatio < 1 ? 'delta.down.fg' : f.growthRatio > 1 ? 'delta.up.fg' : 'fg.muted'} style={{ fontVariantNumeric: 'tabular-nums' }}>{signedPct((f.growthRatio - 1) * 100, lang)}</Text>
              </Flex>
              <Text fontSize="xs" color="fg.muted">{t('analytics.fc.vsBasis', { basis: f.basisYear })}</Text>
            </Flex>
          </Flex>
          <Legend items={[
            { label: t('analytics.fc.actual'), color: 'bar.to' },
            { label: t('analytics.fc.projected'), color: 'forecast.line' },
            { label: t('analytics.fc.basis'), color: 'fg.muted' },
          ]} />
          <AnalyticsChart option={option} ariaLabel={t('analytics.fc.chartLabel')} height={280} />
          <Box borderWidth="1px" borderColor="grid.line" borderRadius="card" overflow="hidden">
            <Box display="grid" gridTemplateColumns={{ base: '1fr', md: 'repeat(2, minmax(0, 1fr))' }}>
              <Tile border={{}} testId="forecast-actual" label={t('analytics.fc.actualToDate', { n: f.weeksObserved })} value={money(f.actualToDate)} icon={<IconCheck />} />
              <Tile border={{ l: true }} testId="forecast-range" label={t('analytics.fc.range')} value={`${money(f.low)} – ${money(f.high)}`} icon={<IconRange />} />
              <Tile border={{ t: true }} testId="forecast-growth" label={t('analytics.fc.growth', { basis: f.basisYear })} value={signedPct((f.growthRatio - 1) * 100, lang)} tone={f.growthRatio < 1 ? 'down' : f.growthRatio > 1 ? 'up' : 'neutral'} icon={<TrendIcon dir={dirOf(String(f.growthRatio - 1))} size={22} />} />
              <Tile border={{ l: true, t: true }} testId="forecast-avgweek" label={t('analytics.fc.avgWeekly')} value={money(f.weeksObserved > 0 ? String(Number(f.actualToDate) / f.weeksObserved) : '0')} icon={<IconAvg />} />
            </Box>
          </Box>
          {fit && fitOption && (
            <Flex data-testid="forecast-fit" direction="column" gap="3" pt="2">
              <Box>
                <Text as="h3" fontSize="md" fontWeight="semibold" color="fg.default">{t('analytics.fc.fit.title')}</Text>
                <Text fontSize="13px" color="fg.muted">{t('analytics.fc.fit.sub')}</Text>
              </Box>
              <Flex gap="6" wrap="wrap">
                <Stat testId="fit-mape" label={t('analytics.fc.fit.mape')} value={fit.mape === null ? '–' : `${signedPct(fit.mape, lang).replace('+', '')}`} />
                <Stat testId="fit-above" label={t('analytics.fc.fit.above')} value={String(fit.above)} />
                <Stat testId="fit-below" label={t('analytics.fc.fit.below')} value={String(fit.below)} />
              </Flex>
              <Legend items={[{ label: t('analytics.fc.actual'), color: 'bar.to' }, { label: t('analytics.fc.fit.model'), color: 'forecast.line' }]} />
              <AnalyticsChart option={fitOption} ariaLabel={t('analytics.fc.fit.chartLabel')} height={220} />
              <Text fontSize="xs" color="fg.muted">{t('analytics.fc.fit.weeks', { n: fit.rows.length })}. {t('analytics.fc.fit.note')}</Text>
            </Flex>
          )}
        </>
      )}
    </AnalyticsCard>
  )
}
