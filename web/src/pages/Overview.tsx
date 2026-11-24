import { Heading, Stack } from '@chakra-ui/react'
import { FilterBar } from '../components/FilterBar'
import { KpiCards } from '../components/KpiCards'
import { QueryState } from '../components/QueryState'
import { TrendChart } from '../components/TrendChart'
import { useKpisQuery, useSalesTrendQuery } from '../gql/hooks'
import { useFiltersStore } from '../state/filters'

export function Overview() {
  const { from, to, grain, countries, compareLastYear } = useFiltersStore()
  const filter = {
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(countries.length ? { countries } : {}),
  }
  const kpis = useKpisQuery({ filter })
  const trend = useSalesTrendQuery({ filter, grain, compareLastYear })

  return (
    <Stack gap="6">
      <Heading size="lg">Overview</Heading>
      <FilterBar min={kpis.data?.kpis.dataFrom} max={kpis.data?.kpis.dataTo} />
      <QueryState isLoading={kpis.isPending} error={kpis.error} isEmpty={false} onRetry={() => void kpis.refetch()}>
        {kpis.data && <KpiCards kpis={kpis.data.kpis} />}
      </QueryState>
      <QueryState
        isLoading={trend.isPending}
        error={trend.error}
        isEmpty={trend.data?.salesTrend.length === 0}
        onRetry={() => void trend.refetch()}
      >
        {trend.data && <TrendChart points={trend.data.salesTrend} compareLastYear={compareLastYear} />}
      </QueryState>
    </Stack>
  )
}
