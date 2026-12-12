import { Box, Flex, Text } from '@chakra-ui/react'
import { useLocale, useT } from '../../i18n'
import type { MessageKey } from '../../i18n'
import type { ChurnOverview } from '../../gql/ml'
import { formatDecimal } from '../../lib/format'
import { pct1 } from '../../lib/money'
import { ChurnEvidence } from './MlEvidence'

const NUM = { fontVariantNumeric: 'tabular-nums' } as const
const TONE: Record<string, { bg: string; fg: string }> = {
  LOW: { bg: 'green.subtle', fg: 'green.fg' },
  MEDIUM: { bg: 'orange.subtle', fg: 'orange.fg' },
  HIGH: { bg: 'red.subtle', fg: 'red.fg' },
}

/** Risiko churn: probabilitas dari model yang dilatih di pipeline. Agregat saja, tanpa Customer ID. */
export function ChurnSection({ data }: { data: ChurnOverview | null | undefined }) {
  const t = useT()
  const lang = useLocale()
  const n = (v: number | string, decimals = 0) => formatDecimal(String(v), { decimals, lang })
  const card = { className: 'card', bg: 'bg.panel', borderRadius: 'xl', borderWidth: '1px', borderColor: 'border.subtle', p: '4' } as const
  return (
    <Flex as="section" aria-labelledby="cust-ch-h" data-testid="churn-section" direction="column" gap="3" minW="0">
      <div>
        <Text as="h2" id="cust-ch-h" fontSize="xl" fontWeight="semibold" color="fg.default">{t('customers.ch.title')}</Text>
        {data && <Text data-testid="churn-definition" color="fg.muted" fontSize="sm" mt="1">{t('customers.ch.def', { days: data.horizonDays, trainUntil: data.trainUntil, testFrom: data.testFrom })}</Text>}
      </div>
      {!data ? (
        <Text data-testid="churn-empty" color="fg.muted">{t('customers.ch.empty')}</Text>
      ) : (
        <>
          <Box display="grid" gap="3" gridTemplateColumns={{ base: '1fr', md: 'repeat(3, 1fr)' }}>
            {data.bands.map((b) => {
              const tone = TONE[b.band] ?? { bg: 'gray.subtle', fg: 'fg.default' }
              const share = data.scoredCustomers > 0 ? (b.customers / data.scoredCustomers) * 100 : 0
              return (
                <Box key={b.band} data-testid={`band-${b.band}`} {...card}>
                  <Text as="span" display="inline-block" px="2" py="0.5" borderRadius="full" bg={tone.bg} color={tone.fg} fontSize="12px" fontWeight="semibold">
                    {t(`customers.ch.band.${b.band}` as MessageKey)}
                  </Text>
                  <Text fontSize="2xl" fontWeight="semibold" color="fg.default" mt="2" style={NUM}>{n(b.customers)}</Text>
                  <Text fontSize="13px" color="fg.muted" style={NUM}>{t('customers.ch.bandShare', { v: pct1(share) })}</Text>
                  <Text fontSize="13px" color="fg.muted" style={NUM}>{t('customers.ch.bandProb', { v: pct1(b.avgProbability * 100) })}</Text>
                </Box>
              )
            })}
          </Box>
          <Box data-testid="churn-metrics" display="grid" gap="3" gridTemplateColumns={{ base: '1fr', sm: 'repeat(2, 1fr)', xl: 'repeat(5, 1fr)' }}>
            {([
              ['auc', n(data.auc, 3), 'customers.ch.aucNote'],
              ['precision', pct1(data.precision * 100), 'customers.ch.precisionNote'],
              ['recall', pct1(data.recall * 100), 'customers.ch.recallNote'],
              ['threshold', n(data.threshold, 2), 'customers.ch.thresholdNote'],
              ['baseRate', pct1(data.baseRate * 100), 'customers.ch.baseRateNote'],
            ] as const).map(([k, v, note]) => (
              <Box key={k} data-testid={`metric-${k}`} {...card}>
                <Text fontSize="13px" color="fg.muted">{t(`customers.ch.m.${k}` as MessageKey)}</Text>
                <Text fontSize="xl" fontWeight="semibold" color="fg.default" style={NUM}>{v}</Text>
                <Text fontSize="12px" color="fg.muted" mt="1">{t(note)}</Text>
              </Box>
            ))}
          </Box>
          <ChurnEvidence data={data} />
          <Text data-testid="churn-scored" fontSize="13px" color="fg.muted" style={NUM}>
            {t('customers.ch.scored', { n: n(data.scoredCustomers), asOf: data.asOf, train: n(data.trainRows), test: n(data.testRows), algo: data.algorithm })}
          </Text>
          <Box data-testid="churn-limits" bg="gray.subtle" borderRadius="xl" p="4">
            <Text fontSize="sm" fontWeight="semibold" color="fg.default">{t('customers.ch.limitsTitle')}</Text>
            <Box as="ul" pl="5" mt="1" fontSize="13px" color="fg.muted">
              {(['l1', 'l2', 'l3', 'l4', 'l5'] as const).map((k) => <li key={k}>{t(`customers.ch.limits.${k}` as MessageKey)}</li>)}
            </Box>
          </Box>
        </>
      )}
    </Flex>
  )
}
