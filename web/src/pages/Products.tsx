import { Box, chakra, Flex, Heading, Text } from '@chakra-ui/react'
import { useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { PageSnapshotButton } from '../app/PageSnapshotButton'
import { StickyBar } from '../app/StickyBar'
import { Segmented } from '../components/analytics/Segmented'
import { ExportMenu } from '../components/export/ExportMenu'
import { CountryMenu } from '../components/overview/CountryMenu'
import { CountryPills } from '../components/overview/CountryPills'
import { ProductTable, type ProductsPageRow } from '../components/products/ProductTable'
import { QueryState } from '../components/QueryState'
import { RetailDatePicker } from '../components/RetailDatePicker'
import { useCountrySummaryQuery, useKpisQuery, useProductsPageQuery } from '../gql/hooks'
import { useLocale, useT } from '../i18n'
import { productsTable } from '../lib/export/adapters/products'
import { formatDecimal } from '../lib/format'
import { pct1 } from '../lib/money'
import { useFiltersStore } from '../state/filters'

const DATA_FROM = '2009-12-01'
const DATA_TO = '2011-12-09'
const SORTS = ['REVENUE', 'UNITS', 'ORDERS', 'CUSTOMERS'] as const
type Sort = (typeof SORTS)[number]
const FIRST = 50

function Stat({ label, value, hint, testId }: { label: string; value: string; hint: string; testId: string }) {
  return (
    <Flex data-testid={testId} direction="column" gap="0.5" flex="1 1 200px" minW="0">
      <Text fontSize="13px" color="fg.muted">{label}</Text>
      <Text fontSize="2xl" fontWeight="semibold" color="fg.default" style={{ fontVariantNumeric: 'tabular-nums' }}>{value}</Text>
      <Text fontSize="13px" color="fg.muted">{hint}</Text>
    </Flex>
  )
}

/** Halaman Produk: daftar produk teratas dengan urutan dari server, filter tanggal dan negara, dan detail "sering dibeli bersama". */
export function Products() {
  const t = useT()
  const lang = useLocale()
  const { from, to, countries, set } = useFiltersStore(useShallow((s) => ({ from: s.from, to: s.to, countries: s.countries, set: s.set })))
  const [sort, setSort] = useState<Sort>('REVENUE')
  const [openCode, setOpenCode] = useState<string | null>(null)
  const range = useMemo(() => ({ ...(from ? { from } : {}), ...(to ? { to } : {}) }), [from, to])
  const filter = useMemo(() => ({ ...range, ...(countries.length ? { countries } : {}) }), [range, countries])

  const q = useProductsPageQuery({ filter, first: FIRST, sort, excludeServiceCodes: true })
  const kpis = useKpisQuery({})
  const countryOptions = useCountrySummaryQuery({}).data?.countrySummary.map((c) => c.country) ?? []
  const min = kpis.data?.kpis.dataFrom ?? DATA_FROM
  const max = kpis.data?.kpis.dataTo ?? DATA_TO
  const hasRange = from !== undefined || to !== undefined
  const rows = useMemo(() => (q.data?.topProducts ?? []) as ProductsPageRow[], [q.data])

  const sharePct = rows.reduce((s, r) => s + r.sharePct, 0)
  const bulk = rows.filter((r) => r.bulkDriven).length

  return (
    <Flex direction="column" gap="5" minW="0">
      <div>
        <Heading as="h1" fontSize="3xl" fontWeight="semibold" letterSpacing="-0.02em" color="fg.default">{t('productsPage.title')}</Heading>
        <Text color="fg.muted" mt="1">{t('productsPage.subtitle')}</Text>
        <Text data-testid="gbp-note" fontSize="13px" color="fg.muted" mt="1">{t('productsPage.gbp')}</Text>
      </div>
      <StickyBar testId="products-sticky">
        <Flex direction="column" gap="3">
        <Flex data-testid="products-filter" columnGap="3" rowGap="2" wrap="wrap" align="center" fontSize="13px">
          <RetailDatePicker value={{ from, to }} min={min} max={max} onApply={(r) => (r.from === min && r.to === max ? set({ from: undefined, to: undefined }) : set({ from: r.from, to: r.to }))} />
          {hasRange && (
            <chakra.button type="button" onClick={() => set({ from: undefined, to: undefined })} color="accent.fg" fontSize="13px" cursor="pointer" px="2" py="1" borderRadius="chip" _hover={{ bg: 'accent.subtle' }}>
              {t('filters.clearRange')}
            </chakra.button>
          )}
          <CountryMenu options={countryOptions} selected={countries} onChange={(next) => set({ countries: next })} />
          <Text color="fg.muted">{t('productsPage.dateNote')}</Text>
          <Box ml="auto"><PageSnapshotButton /></Box>
        </Flex>
        <CountryPills selected={countries} onChange={(next) => set({ countries: next })} />
        </Flex>
      </StickyBar>

      <Flex align="center" gap="3" wrap="wrap">
        <Text fontSize="sm" color="fg.muted">{t('productsPage.sortLabel')}</Text>
        <Segmented
          label={t('productsPage.sortLabel')}
          value={sort}
          options={SORTS.map((s) => ({ value: s, label: t(`productsPage.sort${s}` as const) }))}
          onChange={(s) => { setSort(s); setOpenCode(null) }}
          testId="products-sort"
        />
        <Flex ml="auto">
          <ExportMenu
            disabled={rows.length === 0}
            getTable={() => productsTable(rows, { lang, from, to, countries, dataFrom: kpis.data?.kpis.dataFrom, dataTo: kpis.data?.kpis.dataTo, sortLabel: t(`productsPage.sort${sort}` as const) })}
          />
        </Flex>
      </Flex>

      <QueryState isLoading={q.isPending} error={q.error} isEmpty={false} onRetry={() => void q.refetch()}>
        {rows.length === 0 ? (
          <Text data-testid="products-empty" color="fg.muted">{t('productsPage.empty')}</Text>
        ) : (
          <>
            <Flex data-testid="products-stats" gap="6" wrap="wrap">
              <Stat testId="stat-shown" label={t('productsPage.statShown')} value={formatDecimal(String(rows.length), { decimals: 0, lang })} hint={t('productsPage.statShownHint')} />
              <Stat testId="stat-share" label={t('productsPage.statShare')} value={pct1(sharePct)} hint={t('productsPage.statShareHint')} />
              <Stat testId="stat-bulk" label={t('productsPage.statBulk')} value={formatDecimal(String(bulk), { decimals: 0, lang })} hint={t('productsPage.statBulkHint')} />
            </Flex>
            <ProductTable rows={rows} openCode={openCode} onToggle={(c) => setOpenCode((o) => (o === c ? null : c))} filter={range} />
          </>
        )}
      </QueryState>
    </Flex>
  )
}
