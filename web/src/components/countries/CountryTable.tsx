import { Box, chakra, Flex, Text } from '@chakra-ui/react'
import { useLocale, useT } from '../../i18n'
import type { Derived, SortKey } from '../../lib/countryInsights'
import { formatDecimal } from '../../lib/format'
import { signedPct } from '../../lib/analyticsChart'
import { Flag } from '../Flag'
import { dirOf, TrendIcon } from '../analytics/TrendIcon'
import { CLUSTER_TOKENS } from './ClusterCard'
import { continentKey } from './continent'

export interface SortState { key: SortKey; dir: 'asc' | 'desc' }

const COLS: { key: SortKey; label: Parameters<ReturnType<typeof useT>>[0]; right: boolean }[] = [
  { key: 'country', label: 'countries.tb.country', right: false },
  { key: 'revenue', label: 'countries.tb.revenue', right: true },
  { key: 'sharePct', label: 'countries.tb.share', right: true },
  { key: 'orders', label: 'countries.tb.orders', right: true },
  { key: 'customers', label: 'countries.tb.customers', right: true },
  { key: 'aov', label: 'countries.tb.aov', right: true },
  { key: 'revPerCustomer', label: 'countries.tb.rpc', right: true },
  { key: 'ordersPerCustomer', label: 'countries.tb.opc', right: true },
  { key: 'yoyPct', label: 'countries.tb.yoy', right: true },
]

const ring = { outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '2px' } as const

export function CountryTable({ rows, sort, onSort, selected, onSelect, clusterOf }: {
  rows: readonly Derived[]
  sort: SortState
  onSort: (k: SortKey) => void
  selected: readonly string[]
  onSelect: (country: string) => void
  clusterOf: (country: string) => number | undefined
}) {
  const t = useT()
  const lang = useLocale()
  const n0 = (v: number) => formatDecimal(String(v), { decimals: 0, lang })
  const gbp = (v: number | null, d = 0) => (v === null ? '–' : formatDecimal(v.toFixed(2), { prefix: '£', decimals: d, lang }))
  if (rows.length === 0) return <Text data-testid="countries-table-empty" color="fg.muted" py="6">{t('countries.tb.empty')}</Text>
  return (
    <Box overflowX="auto" tabIndex={0} role="region" aria-label={t('countries.tb.label')} data-testid="countries-table-scroll" borderRadius="chip" _focusVisible={ring}>
      <chakra.table w="100%" minW="940px" fontSize="sm" css={{ borderCollapse: 'separate', borderSpacing: '0' }}>
        <thead>
          <tr>
            {COLS.map((c) => {
              const on = sort.key === c.key
              return (
                <chakra.th key={c.key} scope="col" aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} textAlign={c.right ? 'right' : 'left'} px="2" py="1" fontWeight="semibold" fontSize="xs" color="fg.muted" whiteSpace="nowrap">
                  <chakra.button type="button" data-sort={c.key} onClick={() => onSort(c.key)} display="inline-flex" alignItems="center" gap="1" px="1.5" py="1" borderRadius="chip" color={on ? 'accent.fg' : 'fg.muted'} fontWeight="semibold" cursor="pointer" _hover={{ bg: 'bg.subtle' }} _focusVisible={ring}>
                    {t(c.label)}
                    <span aria-hidden="true">{on ? (sort.dir === 'asc' ? '↑' : '↓') : ''}</span>
                  </chakra.button>
                </chakra.th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const on = selected.includes(r.country)
            const cl = clusterOf(r.country)
            const yoyDir = r.yoyPct === null ? null : dirOf(String(r.yoyPct))
            return (
              <chakra.tr key={r.country} data-country={r.country} data-selected={on ? '' : undefined} onClick={() => onSelect(r.country)} cursor="pointer" data-stripe={i % 2 === 1 ? 'odd' : 'even'} bg={on ? 'accent.subtle' : i % 2 === 1 ? 'bg.subtle' : 'transparent'} _hover={{ bg: on ? 'accent.subtle' : 'accent.subtle', opacity: on ? 1 : 0.85 }}>
                <chakra.td px="2" py="2" minW="220px">
                  <chakra.button type="button" onClick={(e: React.MouseEvent) => { e.stopPropagation(); onSelect(r.country) }} aria-pressed={on} display="flex" alignItems="center" gap="2.5" textAlign="left" bg="transparent" cursor="pointer" borderRadius="chip" _focusVisible={ring}>
                    <Flag country={r.country} size={22} />
                    <Box>
                      <Flex align="center" gap="2" wrap="wrap">
                        <Text fontWeight="medium" color="fg.default">{r.country}</Text>
                        {cl !== undefined && <Box as="span" data-cluster-dot={cl} title={t('countries.cl.name', { n: cl + 1 })} aria-label={t('countries.cl.name', { n: cl + 1 })} role="img" w="2.5" h="2.5" borderRadius="full" bg={CLUSTER_TOKENS[cl % CLUSTER_TOKENS.length]} />}
                        {r.thin && <Text as="span" px="2" borderRadius="pill" bg="bg.subtle" borderWidth="1px" borderColor="grid.line" fontSize="11px" color="fg.muted">{t('countries.tb.thin')}</Text>}
                      </Flex>
                      <Text fontSize="xs" color="fg.muted">{t(continentKey(r.continent))}</Text>
                    </Box>
                  </chakra.button>
                </chakra.td>
                <chakra.td px="2" py="2" textAlign="right" fontWeight="semibold" style={{ fontVariantNumeric: 'tabular-nums' }}>{gbp(r.rev)}</chakra.td>
                <chakra.td px="2" py="2" textAlign="right" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatDecimal(r.sharePct.toFixed(1), { decimals: 1, lang })}%</chakra.td>
                <chakra.td px="2" py="2" textAlign="right" style={{ fontVariantNumeric: 'tabular-nums' }}>{n0(r.orders)}</chakra.td>
                <chakra.td px="2" py="2" textAlign="right" style={{ fontVariantNumeric: 'tabular-nums' }}>{n0(r.customers)}</chakra.td>
                <chakra.td px="2" py="2" textAlign="right" style={{ fontVariantNumeric: 'tabular-nums' }}>{gbp(r.aov, 2)}</chakra.td>
                <chakra.td px="2" py="2" textAlign="right" style={{ fontVariantNumeric: 'tabular-nums' }}>{gbp(r.revPerCustomer)}</chakra.td>
                <chakra.td px="2" py="2" textAlign="right" style={{ fontVariantNumeric: 'tabular-nums' }}>{r.ordersPerCustomer === null ? '–' : formatDecimal(r.ordersPerCustomer.toFixed(1), { decimals: 1, lang })}</chakra.td>
                <chakra.td px="2" py="2" textAlign="right" style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {yoyDir === null ? '–' : (
                    <Flex as="span" align="center" justify="flex-end" gap="1.5" color={yoyDir === 'down' ? 'delta.down.fg' : yoyDir === 'up' ? 'delta.up.fg' : 'fg.muted'} fontWeight="semibold">
                      <TrendIcon dir={yoyDir} size={20} />
                      {signedPct(r.yoyPct as number, lang)}
                    </Flex>
                  )}
                </chakra.td>
              </chakra.tr>
            )
          })}
        </tbody>
      </chakra.table>
    </Box>
  )
}
