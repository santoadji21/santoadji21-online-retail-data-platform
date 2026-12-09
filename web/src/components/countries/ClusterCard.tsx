import { Box, Flex, Text } from '@chakra-ui/react'
import { useLocale, useT } from '../../i18n'
import type { ClusterResult, Level } from '../../lib/countryCluster'
import { formatCompactDecimal, formatDecimal } from '../../lib/format'
import { Flag } from '../Flag'
import { AnalyticsCard } from '../analytics/AnalyticsCard'

/** Warna klaster (token segmen RFM, aman di dua mode). */
export const CLUSTER_TOKENS = ['rfm.champions', 'rfm.loyal', 'rfm.new', 'rfm.attention', 'rfm.lost'] as const

const REV = { high: 'countries.cl.rev.high', mid: 'countries.cl.rev.mid', low: 'countries.cl.rev.low' } as const
const AOV = { high: 'countries.cl.aov.high', mid: 'countries.cl.aov.mid', low: 'countries.cl.aov.low' } as const
const LOY = { high: 'countries.cl.loy.high', mid: 'countries.cl.loy.mid', low: 'countries.cl.loy.low' } as const

export function ClusterCard({ result, excludedNames }: { result: ClusterResult | null; excludedNames: string[] }) {
  const t = useT()
  const lang = useLocale()
  const chip = (text: string, key: string) => (
    <Text key={key} as="span" px="2.5" py="0.5" borderRadius="pill" bg="bg.subtle" color="fg.default" fontSize="xs" borderWidth="1px" borderColor="grid.line">{text}</Text>
  )
  const lv = (l: Level) => l
  return (
    <AnalyticsCard
      testId="countries-clusters"
      title={t('countries.cl.title')}
      sub={t('countries.cl.sub')}
      glyph="cluster"
      info={<Text>{t('countries.cl.info')}</Text>}
      isLoading={false}
      error={null}
      onRetry={() => undefined}
      isNull={false}
    >
      {!result ? (
        <Text data-testid="clusters-empty" color="fg.muted" py="4">{t('countries.cl.needMore')}</Text>
      ) : (
        <>
          <Text data-testid="clusters-meta" fontSize="13px" color="fg.muted">
            {t('countries.cl.meta', { k: result.k, s: formatDecimal(result.silhouette.toFixed(2), { lang }), n: result.assignment.size })}
          </Text>
          <Box display="grid" gridTemplateColumns={{ base: '1fr', md: `repeat(${Math.min(result.k, 3)}, minmax(0, 1fr))`, xl: `repeat(${result.k}, minmax(0, 1fr))` }} gap="3">
            {result.clusters.map((c) => (
              <Flex key={c.index} data-cluster={c.index} direction="column" gap="3" p="4" bg="bg.subtle" borderRadius="card" minW="0">
                <Flex align="center" gap="2">
                  <Box as="span" aria-hidden="true" w="3" h="3" borderRadius="full" flexShrink={0} bg={CLUSTER_TOKENS[c.index % CLUSTER_TOKENS.length]} />
                  <Text fontWeight="semibold" color="fg.default">{t('countries.cl.name', { n: c.index + 1 })}</Text>
                  <Text fontSize="xs" color="fg.muted" ml="auto">{t.n('countries.cl.count', c.members.length)}</Text>
                </Flex>
                <Flex gap="1.5" wrap="wrap">
                  {chip(t(REV[lv(c.revenueLevel)]), 'r')}
                  {chip(t(AOV[lv(c.aovLevel)]), 'a')}
                  {chip(t(LOY[lv(c.loyaltyLevel)]), 'l')}
                </Flex>
                <Box fontSize="13px" style={{ fontVariantNumeric: 'tabular-nums' }}>
                  <Flex justify="space-between"><Text color="fg.muted">{t('countries.cl.avgRev')}</Text><Text fontWeight="semibold">{formatCompactDecimal(c.avgRevenue.toFixed(2), { prefix: '£', lang })}</Text></Flex>
                  <Flex justify="space-between"><Text color="fg.muted">{t('countries.cl.avgAov')}</Text><Text fontWeight="semibold">{formatDecimal(c.avgAov.toFixed(2), { prefix: '£', lang })}</Text></Flex>
                  <Flex justify="space-between"><Text color="fg.muted">{t('countries.cl.avgOpc')}</Text><Text fontWeight="semibold">{formatDecimal(c.avgOrdersPerCustomer.toFixed(1), { decimals: 1, lang })}</Text></Flex>
                </Box>
                <Flex as="ul" role="list" wrap="wrap" gap="1.5" listStyleType="none" p="0" m="0">
                  {c.members.map((m) => (
                    <Flex as="li" key={m.country} align="center" gap="1.5" px="2" py="0.5" bg="bg.panel" borderRadius="chip" fontSize="xs" color="fg.default">
                      <Flag country={m.country} size={14} />
                      {m.country}
                    </Flex>
                  ))}
                </Flex>
              </Flex>
            ))}
          </Box>
          {excludedNames.length > 0 && (
            <Text data-testid="clusters-excluded" fontSize="xs" color="fg.muted">{t('countries.cl.excluded', { list: excludedNames.join(', ') })}</Text>
          )}
        </>
      )}
    </AnalyticsCard>
  )
}
