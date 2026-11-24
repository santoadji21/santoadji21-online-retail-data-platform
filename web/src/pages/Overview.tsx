import { Box, Heading, Progress, Stack, Text } from '@chakra-ui/react'
import { FilterBar } from '../components/FilterBar'
import { KpiCards } from '../components/KpiCards'
import { QueryState } from '../components/QueryState'
import { TrendChart } from '../components/TrendChart'
import { useKpisQuery, useSalesTrendQuery } from '../gql/hooks'
import { useShallow } from 'zustand/react/shallow'
import { useFiltersStore } from '../state/filters'

export function Overview() {
  const { from, to, grain, countries, compareLastYear } = useFiltersStore(
    useShallow((s) => ({ from: s.from, to: s.to, grain: s.grain, countries: s.countries, compareLastYear: s.compareLastYear })),
  )
  const filter = {
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(countries.length ? { countries } : {}),
  }
  const kpis = useKpisQuery({ filter })
  const trend = useSalesTrendQuery({ filter, grain, compareLastYear })

  const busy = kpis.isFetching || trend.isFetching
  const stale = kpis.isPlaceholderData || trend.isPlaceholderData

  return (
    <Stack gap="6">
      <Heading size="lg">Overview</Heading>
      <FilterBar min={kpis.data?.kpis.dataFrom} max={kpis.data?.kpis.dataTo} />
      <Box h="1">{busy && <Progress.Root value={null} size="xs" aria-label="Memuat pembaruan"><Progress.Track><Progress.Range /></Progress.Track></Progress.Root>}</Box>
      <Text role="status" data-testid="stale-status" fontSize="sm" color="fg.muted">
        {stale ? 'Memuat data untuk filter baru \u2014 angka di bawah masih untuk filter sebelumnya' : ''}
      </Text>
      <Stack gap="6" data-testid="overview-content" aria-busy={busy} opacity={stale ? 0.6 : 1} transition="opacity 0.15s">
      <QueryState isLoading={kpis.isPending} error={kpis.error} isEmpty={kpis.data?.kpis.orders === 0} onRetry={() => void kpis.refetch()}>
        {kpis.data && <KpiCards kpis={kpis.data.kpis} />}
      </QueryState>
      <Text fontSize="sm" color="fg.muted">
        Periode parsial: periode belum seluruhnya tercakup oleh data (data 2009-12-01 s/d 2011-12-09) atau terpotong filter.
      </Text>
      <QueryState
        isLoading={trend.isPending}
        error={trend.error}
        isEmpty={trend.data?.salesTrend.length === 0}
        onRetry={() => void trend.refetch()}
      >
        {trend.data && <TrendChart points={trend.data.salesTrend} grain={trend.data.request.grain} compareLastYear={trend.data.request.compareLastYear} />}
      </QueryState>
      </Stack>
    </Stack>
  )
}
