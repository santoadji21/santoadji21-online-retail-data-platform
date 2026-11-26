import { Box, chakra, Flex, Table, Text } from '@chakra-ui/react'
import { Fragment } from 'react'
import { useLocale, useT } from '../../i18n'
import { formatDecimal } from '../../lib/format'
import { pct1 } from '../../lib/money'
import { titleCase } from '../../lib/titleCase'
import type { DateFilter } from '../../gql/analytics'
import { Companions } from '../overview/TopProducts'

export interface ProductsPageRow {
  stockCode: string
  description: string
  units: number
  revenue: string
  sharePct: number
  orders: number
  customers: number
  maxOrderUnitsSharePct: number
  bulkDriven: boolean
}

const Btn = chakra('button')
const NUM = { fontVariantNumeric: 'tabular-nums' } as const

/** Tabel produk teratas; baris dapat dibuka untuk melihat produk yang sering dibeli bersama. Urutan datang dari server. */
export function ProductTable({ rows, openCode, onToggle, filter }: { rows: readonly ProductsPageRow[]; openCode: string | null; onToggle: (code: string) => void; filter: DateFilter }) {
  const t = useT()
  const lang = useLocale()
  const n = (v: number) => formatDecimal(String(v), { decimals: 0, lang })
  const head = (k: Parameters<typeof t>[0], right = false) => (
    <Table.ColumnHeader px="0" pr="4" py="3" color="fg.default" fontWeight="semibold" textAlign={right ? 'right' : 'left'} whiteSpace="nowrap">{t(k)}</Table.ColumnHeader>
  )
  return (
    <Box overflowX="auto">
      <Table.Root size="md" aria-label={t('productsPage.tableLabel')} minW="720px">
        <Table.Header>
          <Table.Row bg="transparent">
            {head('productsPage.colRank')}
            {head('productsPage.colProduct')}
            {head('productsPage.colRevenue', true)}
            {head('productsPage.colUnits', true)}
            {head('productsPage.colOrders', true)}
            {head('productsPage.colCustomers', true)}
            {head('productsPage.colShare', true)}
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {rows.map((r, i) => {
            const open = openCode === r.stockCode
            const name = titleCase(r.description)
            const cell = { px: '0', pr: '4', py: '3', borderColor: 'border.subtle', verticalAlign: 'middle', fontSize: '15px', ...NUM } as const
            return (
              <Fragment key={r.stockCode}>
                <Table.Row bg="transparent" data-product={r.stockCode}>
                  <Table.Cell {...cell} color="fg.muted" w="10">{i + 1}</Table.Cell>
                  <Table.Cell {...cell}>
                    <Btn
                      type="button"
                      aria-expanded={open}
                      aria-label={open ? t('productsPage.collapse', { name }) : t('productsPage.expand', { name })}
                      onClick={() => onToggle(r.stockCode)}
                      display="flex"
                      alignItems="center"
                      gap="2"
                      textAlign="left"
                      cursor="pointer"
                      color="fg.default"
                      borderRadius="chip"
                      px="1"
                      mx="-1"
                      _hover={{ bg: 'bg.subtle' }}
                      _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '1px' }}
                    >
                      <Box as="span" minW="0">
                        <Text as="span" display="block" fontWeight="medium" overflowWrap="anywhere">{name}</Text>
                        <Text as="span" display="block" fontFamily="mono" fontSize="12px" color="fg.muted">{r.stockCode}</Text>
                      </Box>
                      {r.bulkDriven && (
                        <Box as="span" title={t('productsPage.bulkTitle', { pct: pct1(r.maxOrderUnitsSharePct) })} px="2" h="5" display="inline-flex" alignItems="center" borderRadius="8px" bg="tint.literal" color="chipFg.literal" fontSize="12px" fontWeight="semibold" flexShrink={0}>
                          {t('productsPage.bulk')}
                        </Box>
                      )}
                    </Btn>
                  </Table.Cell>
                  <Table.Cell {...cell} textAlign="right" fontWeight="semibold" color="fg.default">{formatDecimal(r.revenue, { decimals: 0, prefix: '£', lang })}</Table.Cell>
                  <Table.Cell {...cell} textAlign="right" color="fg.muted">{n(r.units)}</Table.Cell>
                  <Table.Cell {...cell} textAlign="right" color="fg.muted">{n(r.orders)}</Table.Cell>
                  <Table.Cell {...cell} textAlign="right" color="fg.muted">{n(r.customers)}</Table.Cell>
                  <Table.Cell {...cell} textAlign="right" color="fg.muted">{pct1(r.sharePct)}</Table.Cell>
                </Table.Row>
                {open && (
                  <Table.Row bg="transparent">
                    <Table.Cell colSpan={7} px="0" pt="0" pb="3" borderColor="border.subtle">
                      <Flex><Box flex="1" minW="0"><Companions stockCode={r.stockCode} filter={filter} /></Box></Flex>
                    </Table.Cell>
                  </Table.Row>
                )}
              </Fragment>
            )
          })}
        </Table.Body>
      </Table.Root>
    </Box>
  )
}
