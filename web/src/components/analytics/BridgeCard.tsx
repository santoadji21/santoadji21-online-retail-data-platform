import { Flex, Text } from '@chakra-ui/react'
import { useMemo } from 'react'
import { useGrowthBridgeQuery } from '../../gql/hooks'
import { useLocale, useT } from '../../i18n'
import { buildBridgeOption, bridgeEffectLabel, INSIGHT_COLOR_TOKENS, insightPaletteFromColors, signedMoney, signedPct } from '../../lib/analyticsChart'
import { useNarrow } from '../datepicker/useNarrow'
import { useChartColors } from '../../lib/useChartColors'
import { AnalyticsCard } from './AnalyticsCard'
import { AnalyticsChart } from './AnalyticsChart'

const TOKENS = Object.values(INSIGHT_COLOR_TOKENS)

export function BridgeCard() {
  const t = useT()
  const lang = useLocale()
  const q = useGrowthBridgeQuery()
  const b = q.data?.growthBridge ?? null
  const narrow = useNarrow()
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
    >
      {b && option && (
        <>
          <AnalyticsChart option={option} ariaLabel={t('analytics.br.chartLabel')} height={320} />
          {/* Rincian teks: sama dengan label grafik, terbaca pembaca layar dan di layar sempit. */}
          <Flex as="ul" role="list" aria-label={t('analytics.br.listLabel')} direction="column" listStyleType="none" p="0" m="0" fontSize="sm">
            {b.effects.map((e) => {
              const neg = e.amount.trim().startsWith('-')
              return (
                <Flex as="li" key={e.key} data-effect={e.key} justify="space-between" gap="3" py="2" borderTopWidth="1px" borderColor="divider.line">
                  <Text color="fg.default">{bridgeEffectLabel(lang, e.key)}</Text>
                  <Text fontWeight="medium" color={neg ? 'delta.down.fg' : 'delta.up.fg'} textAlign="right">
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
