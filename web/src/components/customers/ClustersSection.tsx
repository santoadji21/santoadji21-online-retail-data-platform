import { Box, Flex, Text } from '@chakra-ui/react'
import { useLocale, useT } from '../../i18n'
import type { MessageKey } from '../../i18n'
import type { CustomerClusters } from '../../gql/ml'
import { formatDecimal } from '../../lib/format'
import { useCallback } from 'react'
import { pct1 } from '../../lib/money'
import { ClusterEvidence } from './MlEvidence'

const NUM = { fontVariantNumeric: 'tabular-nums' } as const
const KNOWN = ['high_value', 'loyal', 'at_risk', 'new', 'occasional', 'dormant']
const PALETTE = ['blue', 'green', 'orange', 'purple', 'gray'] as const

/** Klaster pelanggan (K-Means atas RFM log, dihitung di pipeline). Deskriptif, bukan prediksi; tanpa Customer ID. */
export function ClustersSection({ data }: { data: CustomerClusters | null | undefined }) {
  const t = useT()
  const lang = useLocale()
  const n = (v: number | string, decimals = 0) => formatDecimal(String(v), { decimals, lang })
  const label = useCallback((k: string) => (KNOWN.includes(k) ? t(`customers.cl.label.${k}` as MessageKey) : k), [t])
  return (
    <Flex as="section" aria-labelledby="cust-cl-h" data-testid="clusters-section" direction="column" gap="3" minW="0">
      <div>
        <Text as="h2" id="cust-cl-h" fontSize="xl" fontWeight="semibold" color="fg.default">{t('customers.cl.title')}</Text>
        <Text color="fg.muted" fontSize="sm" mt="1">{t('customers.cl.sub')}</Text>
      </div>
      {!data || data.clusters.length === 0 ? (
        <Text data-testid="clusters-empty" color="fg.muted">{t('customers.cl.empty')}</Text>
      ) : (
        <>
          <Box data-testid="clusters-meta" className="card" bg="bg.panel" borderRadius="xl" borderWidth="1px" borderColor="border.subtle" p="4">
            <Text fontSize="sm" color="fg.default">{t('customers.cl.meta', { k: data.k, asOf: data.asOf })}</Text>
            <Text data-testid="clusters-silhouette" fontSize="sm" color="fg.muted" mt="1">{t('customers.cl.silhouette', { v: n(data.silhouette, 2) })}</Text>
          </Box>
          <Box display="grid" gap="3" gridTemplateColumns={{ base: '1fr', md: 'repeat(2, 1fr)', xl: 'repeat(3, 1fr)' }}>
            {data.clusters.map((c, i) => {
              const tone = PALETTE[i % PALETTE.length]
              return (
                <Box key={c.cluster} data-testid={`cluster-${c.label}`} className="card" bg="bg.panel" borderRadius="xl" borderWidth="1px" borderColor="border.subtle" p="4" minW="0">
                  <Flex justify="space-between" align="baseline" gap="2">
                    <Text fontWeight="semibold" color="fg.default">{label(c.label)}</Text>
                    <Text fontSize="13px" color="fg.muted" style={NUM}>{pct1(c.sharePct)}</Text>
                  </Flex>
                  <Text data-testid="cluster-customers" fontSize="2xl" fontWeight="semibold" color="fg.default" style={NUM}>{t('customers.cl.customers', { n: n(c.customers) })}</Text>
                  <Flex direction="column" gap="1" mt="2" fontSize="13px" color="fg.muted" style={NUM}>
                    <Text>{t('customers.cl.recency', { n: n(c.avgRecencyDays) })}</Text>
                    <Text>{t('customers.cl.orders', { n: n(c.avgOrders, 1) })}</Text>
                    <Text>{t('customers.cl.revenue', { n: formatDecimal(c.avgRevenue, { decimals: 0, prefix: '£', lang }) })}</Text>
                  </Flex>
                  <Text fontSize="13px" color="fg.muted" mt="3">{t('customers.cl.revShare', { v: pct1(c.revenueSharePct) })}</Text>
                  <Box mt="1" h="8px" borderRadius="full" bg="gray.subtle" overflow="hidden" aria-hidden>
                    <Box h="full" bg={`${tone}.solid`} borderRadius="full" style={{ width: `${Math.max(0, Math.min(100, c.revenueSharePct))}%` }} />
                  </Box>
                </Box>
              )
            })}
          </Box>
          <ClusterEvidence data={data} label={label} />
        </>
      )}
    </Flex>
  )
}
