import { Box, chakra, Flex, Text } from '@chakra-ui/react'
import { useState } from 'react'
import type { CountryRetention } from '../../gql/customers'
import { useLocale, useT } from '../../i18n'
import { formatDecimal } from '../../lib/format'
import { isThin, sortRetention, THIN_CUSTOMERS, type RetentionSort, type RetentionSortKey } from '../../lib/customers'
import { retentionTable } from '../../lib/export/adapters/customers'
import { ExportMenu } from '../export/ExportMenu'
import { Flag } from '../Flag'

const NUM = { fontVariantNumeric: 'tabular-nums' } as const
const ring = { outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '2px' } as const
const COLS: { key: RetentionSortKey; label: Parameters<ReturnType<typeof useT>>[0]; right: boolean }[] = [
  { key: 'country', label: 'customers.ret.col.country', right: false },
  { key: 'customers', label: 'customers.ret.col.customers', right: true },
  { key: 'repeatCustomers', label: 'customers.ret.col.repeat', right: true },
  { key: 'repeatRatePct', label: 'customers.ret.col.rate', right: true },
  { key: 'ordersPerCustomer', label: 'customers.ret.col.opc', right: true },
]

/** Retensi per negara: tabel dapat diurutkan di klien, tanda data tipis, dan catatan sensor kanan. */
export function RetentionSection({ rows, dataTo }: { rows: readonly CountryRetention[]; dataTo: string }) {
  const t = useT()
  const lang = useLocale()
  const [sort, setSort] = useState<RetentionSort>({ key: 'customers', dir: 'desc' })
  const n0 = (v: number) => formatDecimal(String(v), { decimals: 0, lang })
  const sorted = sortRetention(rows, sort)
  const onSort = (key: RetentionSortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'country' ? 'asc' : 'desc' }))
  const cell = { px: '0', pr: '4', py: '2.5', borderBottomWidth: '1px', borderColor: 'border.subtle', fontSize: '14px', verticalAlign: 'middle', ...NUM } as const

  return (
    <Flex as="section" aria-labelledby="cust-ret-h" data-testid="ret-section" direction="column" gap="3" minW="0">
      <Flex justify="space-between" align="flex-start" gap="4" wrap="wrap">
        <div>
          <Text as="h2" id="cust-ret-h" fontSize="xl" fontWeight="semibold" color="fg.default">{t('customers.ret.title')}</Text>
          <Text color="fg.muted" fontSize="sm" mt="1">{t('customers.ret.sub')}</Text>
        </div>
        <ExportMenu disabled={rows.length === 0} getTable={() => retentionTable(sorted, { lang, dataTo })} />
      </Flex>
      {rows.length === 0 ? (
        <Text data-testid="ret-empty" color="fg.muted">{t('customers.ret.empty')}</Text>
      ) : (
        <Box overflowX="auto" tabIndex={0} role="region" aria-label={t('customers.ret.label')} borderRadius="chip" _focusVisible={ring}>
          <chakra.table w="100%" minW="560px" fontSize="sm" css={{ borderCollapse: 'collapse' }} aria-label={t('customers.ret.label')}>
            <thead>
              <tr>
                {COLS.map((c) => {
                  const on = sort.key === c.key
                  return (
                    <chakra.th key={c.key} scope="col" aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} textAlign={c.right ? 'right' : 'left'} pr="4" py="2" fontWeight="semibold" fontSize="13px" color="fg.default" whiteSpace="nowrap" borderBottomWidth="1px" borderColor="border.subtle">
                      <chakra.button type="button" data-sort={c.key} onClick={() => onSort(c.key)} display="inline-flex" alignItems="center" gap="1" px="1.5" py="1" mx="-1.5" borderRadius="chip" color={on ? 'accent.fg' : 'fg.default'} fontWeight="semibold" cursor="pointer" _hover={{ bg: 'bg.subtle' }} _focusVisible={ring}>
                        {t(c.label)}
                        <span aria-hidden="true">{on ? (sort.dir === 'asc' ? '↑' : '↓') : ''}</span>
                      </chakra.button>
                    </chakra.th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.country} data-country={r.country}>
                  <chakra.td {...cell} minW="180px">
                    <Flex align="center" gap="2.5" wrap="wrap">
                      <Flag country={r.country} size={20} />
                      <Text as="span" fontWeight="medium" color="fg.default">{r.country}</Text>
                      {isThin(r) && (
                        <Text as="span" data-thin px="2" borderRadius="pill" bg="bg.subtle" borderWidth="1px" borderColor="grid.line" fontSize="11px" color="fg.muted" title={t('customers.ret.thinTitle', { n: THIN_CUSTOMERS })}>
                          {t('customers.ret.thin')}
                        </Text>
                      )}
                    </Flex>
                  </chakra.td>
                  <chakra.td {...cell} textAlign="right" fontWeight="semibold" color="fg.default">{n0(r.customers)}</chakra.td>
                  <chakra.td {...cell} textAlign="right" color="fg.muted">{n0(r.repeatCustomers)}</chakra.td>
                  <chakra.td {...cell} textAlign="right" color="fg.default">{formatDecimal(r.repeatRatePct.toFixed(1), { decimals: 1, lang })}%</chakra.td>
                  <chakra.td {...cell} textAlign="right" color="fg.muted">{formatDecimal(r.ordersPerCustomer.toFixed(1), { decimals: 1, lang })}</chakra.td>
                </tr>
              ))}
            </tbody>
          </chakra.table>
        </Box>
      )}
      <Text data-testid="ret-censored" role="note" fontSize="13px" color="fg.muted">{t('customers.ret.noteCensored', { to: dataTo })}</Text>
    </Flex>
  )
}
