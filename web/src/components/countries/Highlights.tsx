import { Box, Flex, SimpleGrid, Text } from '@chakra-ui/react'
import type { ReactNode } from 'react'
import { useLocale, useT } from '../../i18n'
import { Flag } from '../Flag'
import { TrendIcon } from '../analytics/TrendIcon'
import { formatDecimal } from '../../lib/format'
import { MIN_CUSTOMERS, MIN_ORDERS, type Insights } from '../../lib/countryInsights'
import { signedPct } from '../../lib/analyticsChart'

function Tile({ title, value, sub, icon, country, tone, testId }: { title: string; value: string; sub: string; icon?: ReactNode; country?: string; tone?: 'up' | 'down'; testId: string }) {
  return (
    <Box minW="0" p="4" bg="bg.subtle" borderRadius="card">
      <Flex align="center" justify="space-between" gap="2">
        <Text fontSize="sm" color="fg.muted">{title}</Text>
        {icon}
      </Flex>
      <Flex align="center" gap="2" mt="1" minW="0">
        {country && <Flag country={country} size={22} />}
        <Text data-testid={testId} fontSize={{ base: 'xl', md: '2xl' }} fontWeight="semibold" letterSpacing="-0.02em" lineHeight="1.2" color={tone === 'up' ? 'delta.up.fg' : tone === 'down' ? 'delta.down.fg' : 'fg.default'} overflowWrap="anywhere" style={{ fontVariantNumeric: 'tabular-nums' }}>{value}</Text>
      </Flex>
      <Text fontSize="13px" color="fg.muted" mt="1">{sub}</Text>
    </Box>
  )
}

/** Enam sorotan portofolio; tiap kartu jujur bila datanya belum cukup. */
export function Highlights({ ins }: { ins: Insights }) {
  const t = useT()
  const lang = useLocale()
  const none = t('countries.in.none')
  const pct = (v: number) => `${formatDecimal(v.toFixed(1), { decimals: 1, lang })}%`
  const gbp = (v: number) => formatDecimal(v.toFixed(2), { prefix: '£', lang })
  const g = (r: Insights['bestGrowth']) => (r ? `${r.country} ${signedPct(r.yoyPct as number, lang)}` : none)
  return (
    <SimpleGrid data-testid="countries-highlights" columns={{ base: 1, sm: 2, xl: 3 }} gap="3">
      <Tile
        testId="hl-conc"
        title={t('countries.in.conc')}
        value={ins.top1 ? pct(ins.top1.sharePct) : none}
        sub={ins.top1 ? t('countries.in.concSub', { country: ins.top1.country, top3: pct(ins.top3Pct) }) : ''}
        country={ins.top1?.country}
      />
      <Tile
        testId="hl-best"
        title={t('countries.in.best')}
        value={g(ins.bestGrowth)}
        sub={t('countries.in.growthSub')}
        tone={ins.bestGrowth ? 'up' : undefined}
        icon={ins.bestGrowth ? <TrendIcon dir="up" size={24} /> : undefined}
        country={ins.bestGrowth?.country}
      />
      <Tile
        testId="hl-worst"
        title={t('countries.in.worst')}
        value={g(ins.worstGrowth)}
        sub={t('countries.in.growthSub')}
        tone={ins.worstGrowth && (ins.worstGrowth.yoyPct as number) < 0 ? 'down' : undefined}
        icon={ins.worstGrowth ? <TrendIcon dir={(ins.worstGrowth.yoyPct as number) < 0 ? 'down' : 'flat'} size={24} /> : undefined}
        country={ins.worstGrowth?.country}
      />
      <Tile
        testId="hl-aov"
        title={t('countries.in.aov')}
        value={ins.topAov ? `${ins.topAov.country} ${gbp(ins.topAov.aov as number)}` : none}
        sub={t('countries.in.aovSub', { n: MIN_ORDERS })}
        country={ins.topAov?.country}
      />
      <Tile
        testId="hl-loyal"
        title={t('countries.in.loyal')}
        value={ins.mostLoyal ? ins.mostLoyal.country : none}
        sub={ins.mostLoyal ? t('countries.in.loyalSub', { n: formatDecimal((ins.mostLoyal.ordersPerCustomer as number).toFixed(1), { decimals: 1, lang }), m: MIN_CUSTOMERS }) : ''}
        country={ins.mostLoyal?.country}
      />
      <Tile testId="hl-thin" title={t('countries.in.thin')} value={t('countries.in.thinValue', { n: ins.thinCount, total: ins.total })} sub={t('countries.in.thinSub', { m: MIN_CUSTOMERS })} />
    </SimpleGrid>
  )
}
