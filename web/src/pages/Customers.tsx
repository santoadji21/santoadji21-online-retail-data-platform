import { Box, chakra, Flex, Heading, Text } from '@chakra-ui/react'
import { useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { PageSnapshotButton } from '../app/PageSnapshotButton'
import { StickyBar } from '../app/StickyBar'
import { AcquisitionSection } from '../components/customers/AcquisitionSection'
import { RetentionSection } from '../components/customers/RetentionSection'
import { ChurnSection } from '../components/customers/ChurnSection'
import { ClustersSection } from '../components/customers/ClustersSection'
import { RfmSection } from '../components/customers/RfmSection'
import { CountryMenu } from '../components/overview/CountryMenu'
import { CountryPills } from '../components/overview/CountryPills'
import { QueryState } from '../components/QueryState'
import { RetailDatePicker } from '../components/RetailDatePicker'
import { useCountryRetentionQuery, useNewCustomersQuery, type AcquisitionGrain } from '../gql/customers'
import { useChurnOverviewQuery, useCustomerClustersQuery } from '../gql/ml'
import { useCountrySummaryQuery, useKpisQuery, useRfmSegmentsQuery } from '../gql/hooks'
import { useT } from '../i18n'
import { aggregatePeriods } from '../lib/customers'
import { useFiltersStore } from '../state/filters'

const DATA_FROM = '2009-12-01'
const DATA_TO = '2011-12-09'

/** Halaman Pelanggan v1: pelanggan baru dan returning, retensi per negara, dan ringkasan segmen RFM. Tanpa Customer ID. */
export function Customers() {
  const t = useT()
  const { from, to, countries, set } = useFiltersStore(useShallow((s) => ({ from: s.from, to: s.to, countries: s.countries, set: s.set })))
  const [grain, setGrain] = useState<AcquisitionGrain>('MONTH')
  const filter = useMemo(() => ({ ...(from ? { from } : {}), ...(to ? { to } : {}), ...(countries.length ? { countries } : {}) }), [from, to, countries])

  const acq = useNewCustomersQuery({ filter, grain })
  const ret = useCountryRetentionQuery()
  const rfm = useRfmSegmentsQuery()
  const clusters = useCustomerClustersQuery()
  const churn = useChurnOverviewQuery()
  const kpis = useKpisQuery({})
  const countryOptions = useCountrySummaryQuery({}).data?.countrySummary.map((c) => c.country) ?? []
  const min = kpis.data?.kpis.dataFrom ?? DATA_FROM
  const max = kpis.data?.kpis.dataTo ?? DATA_TO
  const hasRange = from !== undefined || to !== undefined
  const periods = useMemo(() => aggregatePeriods(acq.data?.newCustomers ?? [], grain, min, max), [acq.data, grain, min, max])

  return (
    <Flex direction="column" gap="8" minW="0">
      <div>
        <Heading as="h1" fontSize="3xl" fontWeight="semibold" letterSpacing="-0.02em" color="fg.default">{t('customers.title')}</Heading>
        <Text color="fg.muted" mt="1">{t('customers.subtitle')}</Text>
        <Text data-testid="customers-note" fontSize="13px" color="fg.muted" mt="1">{t('customers.gbp')}</Text>
      </div>
      <StickyBar testId="customers-sticky">
        <Flex direction="column" gap="3">
        <Flex data-testid="customers-filter" columnGap="3" rowGap="2" wrap="wrap" align="center" fontSize="13px">
          <RetailDatePicker value={{ from, to }} min={min} max={max} onApply={(r) => (r.from === min && r.to === max ? set({ from: undefined, to: undefined }) : set({ from: r.from, to: r.to }))} />
          {hasRange && (
            <chakra.button type="button" onClick={() => set({ from: undefined, to: undefined })} color="accent.fg" fontSize="13px" cursor="pointer" px="2" py="1" borderRadius="chip" _hover={{ bg: 'accent.subtle' }}>
              {t('filters.clearRange')}
            </chakra.button>
          )}
          <CountryMenu options={countryOptions} selected={countries} onChange={(next) => set({ countries: next })} />
          <Text color="fg.muted">{t('customers.dateNote')}</Text>
          <Box ml="auto"><PageSnapshotButton /></Box>
        </Flex>
        <CountryPills selected={countries} onChange={(next) => set({ countries: next })} />
        </Flex>
      </StickyBar>

      <QueryState isLoading={acq.isPending} error={acq.error} isEmpty={false} onRetry={() => void acq.refetch()}>
        <AcquisitionSection rows={periods} grain={grain} onGrain={setGrain} dataFrom={min} dataTo={max} />
      </QueryState>

      <QueryState isLoading={ret.isPending} error={ret.error} isEmpty={false} onRetry={() => void ret.refetch()}>
        <RetentionSection rows={ret.data?.countryRetention ?? []} dataTo={max} />
      </QueryState>

      <QueryState isLoading={rfm.isPending} error={rfm.error} isEmpty={false} onRetry={() => void rfm.refetch()}>
        {rfm.data && rfm.data.rfmSegments.segments.length > 0 ? <RfmSection rfm={rfm.data.rfmSegments} /> : <Text data-testid="rfm-empty" color="fg.muted">{t('customers.rfm.empty')}</Text>}
      </QueryState>

      <QueryState isLoading={clusters.isPending} error={clusters.error} isEmpty={false} onRetry={() => void clusters.refetch()}>
        <ClustersSection data={clusters.data?.customerClusters} />
      </QueryState>

      <QueryState isLoading={churn.isPending} error={churn.error} isEmpty={false} onRetry={() => void churn.refetch()}>
        <ChurnSection data={churn.data?.churnOverview} />
      </QueryState>
    </Flex>
  )
}
