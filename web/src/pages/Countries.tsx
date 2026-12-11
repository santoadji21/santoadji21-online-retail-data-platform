import { Box, chakra, Flex, Heading, Text } from '@chakra-ui/react'
import { useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { AnalyticsCard } from '../components/analytics/AnalyticsCard'
import { Segmented } from '../components/analytics/Segmented'
import { FlowCard } from '../components/countries/FlowCard'
import { ClusterCard } from '../components/countries/ClusterCard'
import { ContinentCard } from '../components/countries/ContinentCard'
import { CountryProfile } from '../components/countries/CountryProfile'
import { CountryTable, type SortState } from '../components/countries/CountryTable'
import { ExportMenu } from '../components/export/ExportMenu'
import { Highlights } from '../components/countries/Highlights'
import { continentKey } from '../components/countries/continent'
import { RetailDatePicker } from '../components/RetailDatePicker'
import { PageSnapshotButton } from '../app/PageSnapshotButton'
import { StickyBar } from '../app/StickyBar'
import { useCountrySummaryQuery, useKpisQuery } from '../gql/hooks'
import { useLocale, useT } from '../i18n'
import { countriesTable } from '../lib/export/adapters/countries'
import { clusterCountries } from '../lib/countryCluster'
import { derive, insights, sortRows, type CountryRow, type SortKey } from '../lib/countryInsights'
import { useFiltersStore } from '../state/filters'

const DATA_FROM = '2009-12-01'
const DATA_TO = '2011-12-09'

const JUMPS = [
  { id: 'countries-highlights-card', key: 'countries.jumpInsight' },
  { id: 'countries-continents', key: 'countries.jumpContinent' },
  { id: 'countries-flow', key: 'countries.jumpFlow' },
  { id: 'countries-clusters', key: 'countries.jumpCluster' },
  { id: 'countries-table-card', key: 'countries.jumpTable' },
  { id: 'countries-profile', key: 'countries.jumpProfile' },
] as const

const reduce = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function Countries() {
  const t = useT()
  const lang = useLocale()
  const { from, to, countries, set } = useFiltersStore(useShallow((s) => ({ from: s.from, to: s.to, countries: s.countries, set: s.set })))
  const range = useMemo(() => ({ ...(from ? { from } : {}), ...(to ? { to } : {}) }), [from, to])
  const q = useCountrySummaryQuery({ filter: range })
  const kpis = useKpisQuery({})
  const min = kpis.data?.kpis.dataFrom ?? DATA_FROM
  const max = kpis.data?.kpis.dataTo ?? DATA_TO
  const hasRange = from !== undefined || to !== undefined

  const rows = useMemo<CountryRow[]>(() => (q.data?.countrySummary ?? []) as CountryRow[], [q.data])
  const derived = useMemo(() => derive(rows), [rows])
  const ins = useMemo(() => insights(rows), [rows])
  const clusters = useMemo(() => clusterCountries(derived), [derived])
  const [continent, setContinent] = useState('ALL')
  const [sort, setSort] = useState<SortState>({ key: 'revenue', dir: 'desc' })

  const continents = useMemo(() => [...new Set(rows.map((r) => r.continent))], [rows])
  const view = useMemo(
    () => sortRows(derived.filter((r) => continent === 'ALL' || r.continent === continent), sort.key, sort.dir),
    [derived, continent, sort],
  )
  const selectedNames = countries.filter((c) => rows.some((r) => r.country === c))
  const profileCountries = selectedNames.length ? selectedNames : rows[0] ? [rows[0].country] : []
  const onSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: key === 'country' ? 'asc' : 'desc' }))
  const goProfile = (c: string) => {
    set({ countries: [c] })
    document.getElementById('countries-profile')?.scrollIntoView?.({ behavior: reduce() ? 'auto' : 'smooth', block: 'start' })
  }

  return (
    <Flex direction="column" gap="5" minW="0">
      <div>
        <Heading as="h1" fontSize="3xl" fontWeight="semibold" letterSpacing="-0.02em" color="fg.default">{t('countries.title')}</Heading>
        <Text color="fg.muted" mt="1">{t('countries.subtitle')}</Text>
        <Text data-testid="gbp-note" fontSize="13px" color="fg.muted" mt="1">{t('countries.gbp')}</Text>
      </div>
      <StickyBar testId="countries-sticky">
        <Flex direction="column" gap="2">
          <Flex as="nav" aria-label={t('countries.jump')} gap="2" wrap="wrap">
            {JUMPS.map((j) => (
              <chakra.button
                key={j.id}
                type="button"
                onClick={() => document.getElementById(j.id)?.scrollIntoView?.({ behavior: reduce() ? 'auto' : 'smooth', block: 'start' })}
                h="8"
                px="3.5"
                borderRadius="pill"
                borderWidth="1px"
                borderColor="grid.line"
                bg="bg.panel"
                color="fg.default"
                fontSize="13px"
                cursor="pointer"
                transitionProperty="background-color, border-color"
                transitionDuration="faster"
                _hover={{ bg: 'accent.subtle', borderColor: 'accent.solid' }}
                _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '2px' }}
                _motionReduce={{ transition: 'none' }}
              >
                {t(j.key)}
              </chakra.button>
            ))}
          </Flex>
          <Flex data-testid="countries-filter" columnGap="3" rowGap="2" wrap="wrap" align="center" fontSize="13px">
            <RetailDatePicker value={{ from, to }} min={min} max={max} onApply={(r) => (r.from === min && r.to === max ? set({ from: undefined, to: undefined }) : set({ from: r.from, to: r.to }))} />
            {hasRange && (
              <chakra.button type="button" onClick={() => set({ from: undefined, to: undefined })} color="accent.fg" fontSize="13px" cursor="pointer" px="2" py="1" borderRadius="chip" _hover={{ bg: 'accent.subtle' }}>
                {t('filters.clearRange')}
              </chakra.button>
            )}
            <Text color="fg.muted">{t('countries.dateNote')}</Text>
          <Box ml="auto"><PageSnapshotButton /></Box>
          </Flex>
        </Flex>
      </StickyBar>

      <div id="countries-highlights-card" style={{ scrollMarginTop: 'calc(var(--header-h, 64px) + 130px)' }}>
        <AnalyticsCard testId="countries-highlights-wrap" title={t('countries.in.title')} sub={t('countries.in.sub')} glyph="spark" isLoading={q.isPending} error={q.error} onRetry={() => void q.refetch()} isNull={!q.isPending && rows.length === 0}>
          <Highlights ins={ins} />
        </AnalyticsCard>
      </div>
      <ContinentCard rows={rows} />
      <FlowCard />
      <ClusterCard result={clusters} excludedNames={clusters ? clusters.excluded : derived.filter((r) => r.thin).map((r) => r.country)} />
      <div id="countries-table-card" style={{ scrollMarginTop: 'calc(var(--header-h, 64px) + 130px)' }}>
        <AnalyticsCard
          testId="countries-table"
          title={t('countries.tb.title')}
          sub={t('countries.tb.sub')}
          glyph="table"
          toolbar={
            <Flex align="center" gap="3" wrap="wrap">
            <ExportMenu
              disabled={view.length === 0}
              getTable={() => countriesTable(view, { lang, from, to, countries, dataFrom: kpis.data?.kpis.dataFrom, dataTo: kpis.data?.kpis.dataTo, continentLabel: continent === 'ALL' ? undefined : t(continentKey(continent)) })}
            />
            <Segmented
              testId="continent-filter"
              label={t('countries.cn.group')}
              value={continent}
              onChange={setContinent}
              options={[{ value: 'ALL', label: t('countries.cn.all') }, ...continents.map((c) => ({ value: c, label: t(continentKey(c)) }))]}
            />
            </Flex>
          }
          isLoading={false}
          error={null}
          onRetry={() => undefined}
          isNull={false}
        >
          <CountryTable rows={view} sort={sort} onSort={onSort} selected={profileCountries} onSelect={goProfile} clusterOf={(c) => clusters?.assignment.get(c)} />
        </AnalyticsCard>
      </div>
      <CountryProfile countries={profileCountries} isDefault={selectedNames.length === 0} range={range} options={rows.map((r) => r.country)} selected={profileCountries} onChange={(next) => set({ countries: next })} />
    </Flex>
  )
}
