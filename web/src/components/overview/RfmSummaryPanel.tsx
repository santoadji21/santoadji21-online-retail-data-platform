import { Box, Flex, Grid, Text } from '@chakra-ui/react'
import { useT } from '../../i18n'
import { formatCompactDecimal, formatDecimal } from '../../lib/format'
import type { RfmSummaryData } from './rfmTypes'
import { pct1, toCents } from '../../lib/money'
import { segmentLabel } from '../../lib/rfm'
import { activeRows, activeSharePct, segmentColor, segmentOnColor } from './rfmUtil'

export function RfmSummaryPanel({ rfm, active }: { rfm: RfmSummaryData; active: ReadonlySet<string> }) {
  const t = useT()
  const on = activeRows(rfm.segments, active)
  if (on.length === 0) {
    return (
      <Flex align="center" justify="center" minH="120px" color="fg.muted" fontSize="sm">
        {t('rfm.noneSelected')}
      </Flex>
    )
  }

  const totalCents = on.reduce((s, r) => s + toCents(r.revenue), 0n)
  const biggest = on.reduce((a, b) => (toCents(b.revenue) > toCents(a.revenue) ? b : a)).segment

  return (
    <Flex direction="column" gap="4">
      <Flex h="28px" gap="2px" borderRadius="md" overflow="hidden">
        {on.map((r) => (
          <Flex
            key={r.segment}
            data-strip={r.segment}
            align="center"
            justify="center"
            fontSize="xs"
            fontWeight="medium"
            style={{ flex: Number(toCents(r.revenue)) || 0, background: segmentColor(r.segment), color: segmentOnColor(r.segment) }}
          >
            {(() => {
              const sh = activeSharePct(toCents(r.revenue), totalCents)
              return sh.tenths >= 80 ? sh.text : null
            })()}
          </Flex>
        ))}
      </Flex>

      {/* Legenda strip: semua segmen, urutan sama dengan kartu di bawah; segmen nonaktif diredupkan tanpa persen. */}
      <Flex data-testid="strip-legend" wrap="wrap" columnGap="4" rowGap="1" fontSize="xs" color="fg.muted" mt="-2">
        {rfm.segments.map((r) => {
          const isOn = active.has(r.segment)
          return (
            <Flex key={r.segment} data-strip-label={r.segment} align="center" gap="1.5" style={{ opacity: isOn ? 1 : 0.35 }}>
              <Box w="8px" h="8px" borderRadius="full" flexShrink={0} style={{ background: segmentColor(r.segment) }} />
              <Text as="span" color="fg.default">{segmentLabel(t, r.segment)}</Text>
              {isOn && <Text as="span">{activeSharePct(toCents(r.revenue), totalCents).text}</Text>}
            </Flex>
          )
        })}
      </Flex>

      <Grid data-testid="segment-grid" templateColumns="repeat(auto-fit, minmax(min(100%, 190px), 1fr))" gap="3">
        {rfm.segments.map((r) => {
          const isOn = active.has(r.segment)
          return (
            <Flex
              key={r.segment}
              data-card={r.segment}
              direction="column"
              gap="1"
              p="3"
              bg="bg.subtle"
              borderRadius="md"
              borderWidth="1px"
              borderColor={isOn && r.segment === biggest ? 'accent.solid' : 'border.subtle'}
              style={{ opacity: isOn ? 1 : 0.35 }}
            >
              <Flex align="center" gap="2" fontSize="sm">
                <Box w="8px" h="8px" borderRadius="full" style={{ background: segmentColor(r.segment) }} />
                <Text flex="1" truncate>{segmentLabel(t, r.segment)}</Text>
                {!isOn ? <Text as="span" fontSize="xs">{t('rfm.inactive')}</Text> : null}
                {isOn && r.segment === biggest ? (
                  <Box data-badge="terbesar" px="2" py="0.5" borderRadius="pill" bg="accent.subtle" color="accent.fg" fontSize="xs" fontWeight="bold" whiteSpace="nowrap">{t('rfm.biggest')}</Box>
                ) : null}
              </Flex>
              <Text fontSize="lg" fontWeight="bold">{formatCompactDecimal(r.revenue, { prefix: '£' })}</Text>
              <Text fontSize="xs" color="fg.muted">{t('rfm.shareOfAll', { pct: pct1(r.revenueSharePct) })}</Text>
              <Flex justify="space-between" fontSize="xs" color="fg.muted" mt="auto" pt="2" borderTopWidth="1px" borderColor="border.subtle">
                <Text>{t.n('rfm.perCustomerCount', r.customers, { n: formatDecimal(String(r.customers), { decimals: 0 }) })}</Text>
                <Text>{t('rfm.perCustomerRev', { v: formatDecimal(r.revenuePerCustomer, { prefix: '£' }) })}</Text>
              </Flex>
            </Flex>
          )
        })}
      </Grid>

      <Text fontSize="xs" color="fg.muted">
        {t('rfm.staticNote', { asOf: rfm.asOf })}
      </Text>
    </Flex>
  )
}

/** Total revenue + jumlah pelanggan untuk sisi kanan header kartu Ringkasan Segmen. */
export function RfmSummaryTotals({ rfm }: { rfm: RfmSummaryData }) {
  const t = useT()
  return (
    <Box textAlign="right" data-testid="segment-totals">
      <Text fontSize="xl" fontWeight="bold">{formatCompactDecimal(rfm.totalRevenue, { prefix: '£' })}</Text>
      <Text fontSize="xs" color="fg.muted">{t.n('rfm.customersCount', rfm.totalCustomers, { n: formatDecimal(String(rfm.totalCustomers), { decimals: 0 }) })}</Text>
    </Box>
  )
}
