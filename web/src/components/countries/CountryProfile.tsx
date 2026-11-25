import { Box, Flex, Text } from '@chakra-ui/react'
import { useMemo } from 'react'
import { useKpisQuery, useSalesTrendQuery, useTopProductsQuery } from '../../gql/hooks'
import { useT } from '../../i18n'
import { formatCompactDecimal } from '../../lib/format'
import { Flag } from '../Flag'
import { QueryState } from '../QueryState'
import { TrendChart } from '../TrendChart'
import { AnalyticsCard } from '../analytics/AnalyticsCard'
import { CountryMenu } from '../overview/CountryMenu'
import { KpiCardsV4 } from '../overview/KpiCardsV4'
import { TopProducts } from '../overview/TopProducts'

function ProfileBody({ countries, isDefault, range }: { countries: string[]; isDefault: boolean; range: { from?: string; to?: string } }) {
  const t = useT()
  const filter = useMemo(() => ({ ...range, countries }), [range, countries])
  const kpis = useKpisQuery({ filter })
  const trend = useSalesTrendQuery({ filter, grain: 'MONTH', compareLastYear: true })
  const products = useTopProductsQuery({ filter, first: 8 })
  return (
    <>
      <Flex align="center" gap="3" data-testid="profile-head">
        {countries.length === 1 && <Flag country={countries[0]} size={32} />}
        <Text fontSize="2xl" fontWeight="semibold" letterSpacing="-0.02em" color="fg.default">{countries.length === 1 ? countries[0] : t('countries.pf.multi', { n: countries.length })}</Text>
      </Flex>
      {countries.length > 1 && (
        <Flex as="ul" role="list" wrap="wrap" gap="1.5" listStyleType="none" p="0" m="0">
          {countries.map((c) => (
            <Flex as="li" key={c} align="center" gap="1.5" px="2" py="0.5" bg="bg.subtle" borderRadius="chip" fontSize="xs" color="fg.default"><Flag country={c} size={14} />{c}</Flex>
          ))}
        </Flex>
      )}
      {isDefault && <Text data-testid="profile-default" fontSize="xs" color="fg.muted">{t('countries.pf.default')}</Text>}
      <QueryState isLoading={kpis.isPending} error={kpis.error} isEmpty={kpis.data?.kpis.orders === 0} onRetry={() => void kpis.refetch()}>
        {kpis.data && <KpiCardsV4 kpis={kpis.data.kpis} championsShare={null} />}
      </QueryState>
      <Box>
        <Text fontWeight="semibold" mb="2" color="fg.default">{t('countries.pf.trend')}</Text>
        <QueryState isLoading={trend.isPending} error={trend.error} isEmpty={trend.data?.salesTrend.length === 0} onRetry={() => void trend.refetch()}>
          {trend.data && (
            <TrendChart
              points={trend.data.salesTrend}
              grain={trend.data.request.grain}
              compareLastYear={trend.data.request.compareLastYear}
              total={kpis.data ? formatCompactDecimal(kpis.data.kpis.revenue, { prefix: '£' }) : undefined}
            />
          )}
        </QueryState>
      </Box>
      <Box>
        <Text fontWeight="semibold" mb="2" color="fg.default">{t('countries.pf.products')}</Text>
        <QueryState isLoading={products.isPending} error={products.error} isEmpty={products.data?.topProducts.length === 0} onRetry={() => void products.refetch()}>
          {products.data && <TopProducts rows={products.data.topProducts} filter={range} />}
        </QueryState>
      </Box>
      <Text fontSize="xs" color="fg.muted">{t('countries.pf.rfmNote')}</Text>
    </>
  )
}

/** Profil negara terpilih (filter Negara di kartu ini, menu dan state sama dengan Overview) atau negara teratas bila belum ada pilihan. RFM belum tersedia per negara (dinyatakan). */
export function CountryProfile({ countries, isDefault, range, options, selected, onChange }: {
  countries: string[]
  isDefault: boolean
  range: { from?: string; to?: string }
  options: readonly string[]
  selected: readonly string[]
  onChange: (next: string[]) => void
}) {
  const t = useT()
  return (
    <AnalyticsCard testId="countries-profile" title={t('countries.pf.title')} sub={t('countries.pf.sub')} glyph="spark" toolbar={<CountryMenu options={options} selected={selected} onChange={onChange} />} isLoading={false} error={null} onRetry={() => undefined} isNull={false}>
      {countries.length ? <ProfileBody countries={countries} isDefault={isDefault} range={range} /> : <Text color="fg.muted" py="4">{t('countries.pf.none')}</Text>}
    </AnalyticsCard>
  )
}
