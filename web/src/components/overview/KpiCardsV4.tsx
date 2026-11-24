import { Flex, SimpleGrid, Text } from '@chakra-ui/react'
import type { ReactNode } from 'react'
import { colorVar } from '../../lib/tokenVar'
import { formatCompactDecimal, formatDecimal } from '../../lib/format'
import { pct1 } from '../../lib/money'
import { useT } from '../../i18n'
import { DeltaPill } from './DeltaPill'
import type { KpisData } from './overviewTypes'

function Delta({ value }: { value: number | null }) {
  const t = useT()
  return (
    <Flex data-testid="kpi-delta" align="center" flexWrap="wrap" columnGap="2" rowGap="1" minH="24px" fontSize="xs">
      <DeltaPill value={value} />
      <Text data-testid="kpi-delta-label" as="span" color="fg.muted" whiteSpace="nowrap">{t('kpi.vsLastYear')}</Text>
    </Flex>
  )
}

const icon = (d: ReactNode) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
)
// Jalur SVG dari prototipe desain pemilik (users, currency, shopping bag, trophy).
const ICONS = {
  customers: icon(<path d="M17 21v-2a4 4 0 00-4-4H7a4 4 0 00-4 4v2M10 11a4 4 0 100-8 4 4 0 000 8M21 21v-2a4 4 0 00-3-3.9" />),
  revenue: icon(<path d="M12 2v20M17 6H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" />),
  aov: icon(<path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4zM3 6h18M16 10a4 4 0 01-8 0" />),
  champions: icon(<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0zM17 5h3v2a3 3 0 01-3 3M7 5H4v2a3 3 0 003 3" />),
}

function Card({ n, id, title, value, sub, icon: ic, delta }: { n: 1 | 2 | 3 | 4; id?: string; title: string; value: string; sub?: string; icon: ReactNode; delta?: number | null }) {
  return (
    <Flex data-testid={id} data-kpi-card={n} direction="column" justify="space-between" gap="4" minW="0" px="5" py="5" bg="bg.panel" borderRadius="card" boxShadow="card">
      <Flex justify="space-between" align="center" gap="3">
        <Text data-kpi-title fontSize="sm" color="fg.default" title={title} whiteSpace="nowrap" overflow="hidden" textOverflow="ellipsis" minW="0">{title}</Text>
        <Flex data-kpi-icon={n} align="center" justify="center" w="10" h="10" borderRadius="full" color="white" flexShrink={0} style={{ background: `linear-gradient(135deg, ${colorVar(`kpi.icon.${n}.from`)}, ${colorVar(`kpi.icon.${n}.to`)})` }}>
          {ic}
        </Flex>
      </Flex>
      <Text fontSize="28px" fontWeight="semibold" lineHeight="1.1" letterSpacing="-0.01em" style={{ fontVariantNumeric: 'tabular-nums' }}>{value}</Text>
      {/* Tinggi tetap untuk blok bawah: nilai di semua kartu sejajar walau catatan Champions dua baris. */}
      <Flex data-kpi-foot align="flex-start" minH="9">
        {delta !== undefined ? <Delta value={delta} /> : <Text fontSize="xs" color="fg.muted">{sub}</Text>}
      </Flex>
    </Flex>
  )
}

export function KpiCardsV4({ kpis, championsShare }: { kpis: KpisData; championsShare: { pct: number } | null }) {
  const t = useT()
  return (
    <SimpleGrid data-testid="kpi-grid" columns={2} gap="4" h="100%" style={{ gridTemplateRows: '1fr 1fr' }}>
      <Card n={1} title={t('kpi.totalCustomers')} value={formatDecimal(String(kpis.customers), { decimals: 0 })} icon={ICONS.customers} delta={kpis.yoy.customersPct} />
      <Card n={2} title={t('kpi.totalRevenue')} value={formatCompactDecimal(kpis.revenue, { prefix: '£' })} icon={ICONS.revenue} delta={kpis.yoy.revenuePct} />
      <Card n={3} title={t('kpi.avgOrderValue')} value={kpis.avgOrderValue === null ? t('common.notAvailable').toLowerCase() : formatDecimal(kpis.avgOrderValue, { prefix: '£' })} icon={ICONS.aov} delta={kpis.yoy.avgOrderValuePct} />
      <Card n={4} id="kpi-champions" title={t('kpi.championsShare')} value={championsShare ? pct1(championsShare.pct) : '–'} sub={t('kpi.championsNote')} icon={ICONS.champions} />
    </SimpleGrid>
  )
}
