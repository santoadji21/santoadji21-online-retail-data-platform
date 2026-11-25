import { Box, Flex, Text } from '@chakra-ui/react'
import { useMemo } from 'react'
import { useGrowthBridgeQuery } from '../../gql/hooks'
import { useLocale, useT } from '../../i18n'
import { buildBridgeOption, bridgeEffectLabel, INSIGHT_COLOR_TOKENS, insightPaletteFromColors, signedMoney, signedPct } from '../../lib/analyticsChart'
import { useNarrow } from '../datepicker/useNarrow'
import { useChartColors } from '../../lib/useChartColors'
import { AnalyticsCard } from './AnalyticsCard'
import { AnalyticsChart } from './AnalyticsChart'
import { dirOf, TrendIcon } from './TrendIcon'
import { formatDecimal } from '../../lib/format'

const TOKENS = Object.values(INSIGHT_COLOR_TOKENS)

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'up' | 'down' | 'flat' }) {
  const color = tone === 'up' ? 'delta.up.fg' : tone === 'down' ? 'delta.down.fg' : 'fg.default'
  return (
    <Box minW="0">
      <Text fontSize="xs" color="fg.muted">{label}</Text>
      <Text fontSize={{ base: '2xl', md: '3xl' }} fontWeight="semibold" letterSpacing="-0.02em" lineHeight="1.15" color={color} overflowWrap="anywhere" style={{ fontVariantNumeric: 'tabular-nums' }}>
        {value}
        {sub && <Text as="span" fontSize="sm" fontWeight="medium" letterSpacing="0" ml="2">{sub}</Text>}
      </Text>
    </Box>
  )
}

export function BridgeCard() {
  const t = useT()
  const lang = useLocale()
  const q = useGrowthBridgeQuery()
  const b = q.data?.growthBridge ?? null
  const narrow = useNarrow()
  const netN = b ? Number(b.revenueTo) - Number(b.revenueFrom) : 0
  const net = b ? netN.toFixed(2) : '0'
  const netPct = b && Number(b.revenueFrom) !== 0 ? (netN / Number(b.revenueFrom)) * 100 : 0
  const colors = useChartColors(TOKENS)
  const palette = useMemo(() => insightPaletteFromColors(colors), [colors])
  const option = useMemo(() => (b ? buildBridgeOption(b, { palette, lang, narrow }) : null), [b, palette, lang, narrow])

  return (
    <AnalyticsCard
      testId="analytics-bridge"
      title={t('analytics.br.title')}
      sub={b ? t('analytics.br.sub', { week: b.throughWeek, from: b.yearFrom, to: b.yearTo }) : undefined}
      isLoading={q.isPending}
      error={q.error}
      onRetry={() => void q.refetch()}
      isNull={!b}
      glyph="bridge"
    >
      {b && option && (
        <>
          <Flex data-testid="bridge-summary" gap={{ base: '4', md: '8' }} wrap="wrap" align="center">
            <Stat label={t('analytics.br.from', { year: b.yearFrom })} value={formatDecimal(b.revenueFrom, { prefix: '£', decimals: 0, lang })} />
            <Stat label={t('analytics.br.to', { year: b.yearTo })} value={formatDecimal(b.revenueTo, { prefix: '£', decimals: 0, lang })} />
            <Flex align="center" gap="3">
              <TrendIcon dir={dirOf(net)} size={40} />
              <Stat label={t('analytics.br.net')} value={signedMoney(net, lang)} tone={dirOf(net)} sub={signedPct(netPct, lang)} />
            </Flex>
          </Flex>
          <AnalyticsChart option={option} ariaLabel={t('analytics.br.chartLabel')} height={320} />
          {/* Rincian teks: sama dengan label grafik, terbaca pembaca layar dan di layar sempit. */}
          <Flex as="ul" role="list" aria-label={t('analytics.br.listLabel')} direction="column" listStyleType="none" p="0" m="0" fontSize="sm">
            {b.effects.map((e) => {
              const neg = e.amount.trim().startsWith('-')
              return (
                <Flex as="li" key={e.key} data-effect={e.key} justify="space-between" gap="3" py="2" borderTopWidth="1px" borderColor="divider.line">
                  <Flex align="center" gap="3" minW="0">
                    <TrendIcon dir={dirOf(e.amount)} />
                    <Text color="fg.default">{bridgeEffectLabel(lang, e.key)}</Text>
                  </Flex>
                  <Text fontWeight="semibold" color={dirOf(e.amount) === 'flat' ? 'fg.muted' : neg ? 'delta.down.fg' : 'delta.up.fg'} textAlign="right" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {signedMoney(e.amount, lang)} ({signedPct(e.pct, lang)})
                  </Text>
                </Flex>
              )
            })}
          </Flex>
        </>
      )}
    </AnalyticsCard>
  )
}
