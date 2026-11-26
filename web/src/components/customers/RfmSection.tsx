import { Box, Flex, Table, Text } from '@chakra-ui/react'
import { Link } from 'react-router-dom'
import { useLocale, useT } from '../../i18n'
import { formatDecimal } from '../../lib/format'
import { pct1 } from '../../lib/money'
import { segmentLabel } from '../../lib/rfm'
import type { RfmSummaryData } from '../overview/rfmTypes'
import { segmentColor } from '../overview/rfmUtil'

const NUM = { fontVariantNumeric: 'tabular-nums' } as const

/** Ringkasan segmen RFM (statis): jumlah dan porsi pelanggan per segmen, dengan tautan ke donat di Overview. */
export function RfmSection({ rfm }: { rfm: RfmSummaryData }) {
  const t = useT()
  const lang = useLocale()
  const n = (v: number) => formatDecimal(String(v), { decimals: 0, lang })
  const total = rfm.totalCustomers
  const share = (c: number) => pct1(total > 0 ? (c / total) * 100 : 0)
  const head = { px: '0', pr: '4', py: '2', color: 'fg.default', fontWeight: 'semibold', whiteSpace: 'nowrap', fontSize: '13px' } as const
  const cell = { px: '0', pr: '4', py: '2.5', borderColor: 'border.subtle', fontSize: '14px', verticalAlign: 'middle', ...NUM } as const
  return (
    <Flex as="section" aria-labelledby="cust-rfm-h" data-testid="rfm-section" direction="column" gap="3" minW="0">
      <div>
        <Text as="h2" id="cust-rfm-h" fontSize="xl" fontWeight="semibold" color="fg.default">{t('customers.rfm.title')}</Text>
        <Text data-testid="rfm-static-note" color="fg.muted" fontSize="sm" mt="1">{t('customers.rfm.sub', { asOf: rfm.asOf })}</Text>
      </div>
      <Flex h="14px" gap="2px" borderRadius="md" overflow="hidden" aria-hidden>
        {rfm.segments.map((s) => <Box key={s.segment} style={{ flex: s.customers, background: segmentColor(s.segment) }} />)}
      </Flex>
      <Box overflowX="auto">
        <Table.Root size="sm" aria-label={t('customers.rfm.label')}>
          <Table.Header>
            <Table.Row bg="transparent">
              <Table.ColumnHeader {...head}>{t('customers.rfm.col.segment')}</Table.ColumnHeader>
              <Table.ColumnHeader {...head} textAlign="right">{t('customers.rfm.col.customers')}</Table.ColumnHeader>
              <Table.ColumnHeader {...head} textAlign="right">{t('customers.rfm.col.share')}</Table.ColumnHeader>
              <Table.ColumnHeader {...head} textAlign="right" pr="0">{t('customers.rfm.col.revShare')}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {rfm.segments.map((s) => (
              <Table.Row key={s.segment} bg="transparent" data-segment={s.segment}>
                <Table.Cell {...cell}>
                  <Flex align="center" gap="2">
                    <Box as="span" aria-hidden w="10px" h="10px" borderRadius="full" flexShrink={0} style={{ background: segmentColor(s.segment) }} />
                    <Text as="span" color="fg.default" fontWeight="medium">{segmentLabel(t, s.segment)}</Text>
                  </Flex>
                </Table.Cell>
                <Table.Cell {...cell} textAlign="right" fontWeight="semibold" color="fg.default">{n(s.customers)}</Table.Cell>
                <Table.Cell {...cell} textAlign="right" color="fg.muted">{share(s.customers)}</Table.Cell>
                <Table.Cell {...cell} textAlign="right" pr="0" color="fg.muted">{pct1(s.revenueSharePct)}</Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      </Box>
      <Flex justify="space-between" align="center" gap="3" wrap="wrap" fontSize="sm">
        <Text data-testid="rfm-total" color="fg.muted">{t('customers.rfm.total', { n: n(total) })}</Text>
        <Text as="span" color="accent.fg"><Link to="/" data-testid="rfm-link" style={{ color: 'inherit', textDecoration: 'underline' }}>{t('customers.rfm.link')}</Link></Text>
      </Flex>
    </Flex>
  )
}
