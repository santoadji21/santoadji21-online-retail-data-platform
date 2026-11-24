import { Box, Button, chakra, Flex, Text } from '@chakra-ui/react'
import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useBasketPairsQuery, useKpisQuery } from '../../gql/hooks'
import type { BasketSort } from '../../gql/analytics'
import { useLocale, useT } from '../../i18n'
import { fixed, liftStep, ratioPct } from '../../lib/basket'
import { formatDecimal } from '../../lib/format'
import { titleCase } from '../../lib/titleCase'
import { useFiltersStore } from '../../state/filters'
import { RetailDatePicker } from '../RetailDatePicker'
import { AnalyticsCard } from './AnalyticsCard'

const SORTS: BasketSort[] = ['LIFT', 'PAIR_ORDERS', 'CONFIDENCE']
const MIN_OPTIONS = [10, 30, 50, 100]
const LIMIT = 20
const DATA_FROM = '2009-12-01'
const DATA_TO = '2011-12-09'

/** Baris filter kecil halaman Analytics: hanya rentang tanggal (store bersama dengan Overview). */
export function AnalyticsFilterRow() {
  const t = useT()
  const { from, to, set } = useFiltersStore(useShallow((s) => ({ from: s.from, to: s.to, set: s.set })))
  const kpis = useKpisQuery({})
  const min = kpis.data?.kpis.dataFrom ?? DATA_FROM
  const max = kpis.data?.kpis.dataTo ?? DATA_TO
  const hasRange = from !== undefined || to !== undefined
  return (
    <Flex data-testid="analytics-filter" columnGap="3" rowGap="2" wrap="wrap" align="center" fontSize="13px">
      <RetailDatePicker
        value={{ from, to }}
        min={min}
        max={max}
        onApply={(r) => (r.from === min && r.to === max ? set({ from: undefined, to: undefined }) : set({ from: r.from, to: r.to }))}
      />
      {hasRange && (
        <Button size="xs" variant="ghost" color="accent.solid" fontSize="13px" onClick={() => set({ from: undefined, to: undefined })}>
          {t('filters.clearRange')}
        </Button>
      )}
      <Text color="fg.muted">{t('analytics.bk.rangeNote')}</Text>
    </Flex>
  )
}

const selectProps = {
  display: 'block',
  mt: '1',
  maxW: '100%',
  px: '3',
  py: '1.5',
  borderRadius: 'chip',
  borderWidth: '1px',
  borderColor: 'border.subtle',
  bg: 'bg.subtle',
  color: 'fg.default',
  fontSize: 'sm',
  cursor: 'pointer',
} as const

export function BasketCard() {
  const t = useT()
  const lang = useLocale()
  const { from, to } = useFiltersStore(useShallow((s) => ({ from: s.from, to: s.to })))
  const [sort, setSort] = useState<BasketSort>('LIFT')
  const [minPairOrders, setMin] = useState(30)
  const filter = { ...(from ? { from } : {}), ...(to ? { to } : {}) }
  const q = useBasketPairsQuery({ filter, sort, minPairOrders, limit: LIMIT })
  const data = q.data?.basketPairs
  const th = { px: '2', py: '2', textAlign: 'right' as const, fontWeight: 'semibold', fontSize: 'xs', color: 'fg.muted', whiteSpace: 'nowrap' as const }

  return (
    <AnalyticsCard
      testId="analytics-basket"
      title={t('analytics.bk.title')}
      sub={t('analytics.bk.sub')}
      isLoading={q.isPending}
      error={q.error}
      onRetry={() => void q.refetch()}
      isNull={false}
    >
      <Flex gap="4" wrap="wrap" align="flex-end">
        <Text as="label" fontSize="xs" color="fg.muted">
          {t('analytics.bk.sort')}
          <chakra.select data-testid="basket-sort" value={sort} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setSort(e.target.value as BasketSort)} {...selectProps}>
            {SORTS.map((s) => (
              <option key={s} value={s}>{t(`analytics.bk.sort${s}`)}</option>
            ))}
          </chakra.select>
        </Text>
        <Text as="label" fontSize="xs" color="fg.muted">
          {t('analytics.bk.minPairs')}
          <chakra.select data-testid="basket-min" value={String(minPairOrders)} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setMin(Number(e.target.value))} {...selectProps}>
            {MIN_OPTIONS.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </chakra.select>
        </Text>
      </Flex>
      {data && (
        <Text data-testid="basket-honest" fontSize="xs" color="fg.muted">
          {t('analytics.bk.honest', { from: data.appliedFrom, to: data.appliedTo, n: formatDecimal(String(data.totalOrders), { decimals: 0, lang }) })}
        </Text>
      )}
      <Text data-testid="basket-lift-help" fontSize="xs" color="fg.muted">{t('analytics.bk.liftHelp')}</Text>
      {data && data.pairs.length === 0 && <Text data-testid="basket-empty" color="fg.muted" py="6">{t('analytics.bk.empty')}</Text>}
      {data && data.pairs.length > 0 && (
        <Box overflowX="auto" data-testid="basket-scroll" tabIndex={0} role="region" aria-label={t('analytics.bk.table')} borderRadius="chip" opacity={q.isPlaceholderData ? 0.6 : 1} _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '2px' }}>
          <chakra.table w="100%" minW="640px" fontSize="sm" css={{ borderCollapse: 'separate', borderSpacing: '0 3px' }}>
            <thead>
              <tr>
                <chakra.th {...th} textAlign="left">{t('analytics.bk.colPair')}</chakra.th>
                <chakra.th {...th}>{t('analytics.bk.colOrders')}</chakra.th>
                <chakra.th {...th}>{t('analytics.bk.colSupport')}</chakra.th>
                <chakra.th {...th}>{t('analytics.bk.colConfAB')}</chakra.th>
                <chakra.th {...th}>{t('analytics.bk.colConfBA')}</chakra.th>
                <chakra.th {...th}>{t('analytics.bk.colLift')}</chakra.th>
              </tr>
            </thead>
            <tbody>
              {data.pairs.map((p) => {
                const step = liftStep(p.lift)
                const num = { px: '2', py: '2', textAlign: 'right' as const, style: { fontVariantNumeric: 'tabular-nums' } }
                return (
                  <tr key={`${p.productA}|${p.productB}`} data-pair={`${p.productA}|${p.productB}`}>
                    <chakra.td px="2" py="2" minW="240px">
                      <Text title={p.nameA} fontWeight="medium">{titleCase(p.nameA)}</Text>
                      <Text title={p.nameB} color="fg.muted">+ {titleCase(p.nameB)}</Text>
                    </chakra.td>
                    <chakra.td {...num}>{formatDecimal(String(p.pairOrders), { decimals: 0, lang })}</chakra.td>
                    <chakra.td {...num}>{fixed(p.supportPct, 2, lang)}%</chakra.td>
                    <chakra.td {...num}>{ratioPct(p.confidenceAB, lang)}</chakra.td>
                    <chakra.td {...num}>{ratioPct(p.confidenceBA, lang)}</chakra.td>
                    <chakra.td
                      data-lift-cell
                      data-step={step}
                      {...num}
                      fontWeight="semibold"
                      borderRadius="chip"
                      bg={step === 0 ? 'bg.subtle' : `matrix.${step}`}
                      color={step === 0 ? 'fg.muted' : `matrixOn.${step}`}
                    >
                      {fixed(p.lift, 2, lang)}
                    </chakra.td>
                  </tr>
                )
              })}
            </tbody>
          </chakra.table>
        </Box>
      )}
    </AnalyticsCard>
  )
}
