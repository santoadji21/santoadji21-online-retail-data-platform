import { Box, Flex, SimpleGrid, Text } from '@chakra-ui/react'
import type { ReactNode } from 'react'
import { formatCompactDecimal, formatDecimal } from '../../lib/format'
import type { KpisData } from './overviewTypes'

const pct1 = (n: number) => Math.abs(n).toFixed(1).replace('.', ',')

function Delta({ value }: { value: number | null }) {
  const ok = value !== null && Number.isFinite(value)
  const up = ok && value >= 0
  const label = !ok ? 'tidak tersedia dibanding tahun lalu' : `${up ? 'naik' : 'turun'} ${pct1(value)}% dibanding tahun lalu`
  return (
    <Flex align="center" gap="2" mt="2" fontSize="xs">
      <Box as="span" role="img" aria-label={label} px="2" py="0.5" borderRadius="pill" fontWeight="semibold" bg={!ok ? 'bg.subtle' : up ? 'delta.up.bg' : 'delta.down.bg'} color={!ok ? 'fg.muted' : up ? 'delta.up.fg' : 'delta.down.fg'}>
        {ok ? `${up ? '▲' : '▼'} ${pct1(value)}%` : '–'}
      </Box>
      <Text as="span" color="fg.muted">vs tahun lalu</Text>
    </Flex>
  )
}

const icon = (d: ReactNode) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
)
const ICONS = {
  customers: icon(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2 .6 3.5 2.4 3.5 5" /></>),
  revenue: icon(<><path d="M4 19V9M10 19V5M16 19v-7M22 19H2" /></>),
  aov: icon(<><path d="M6 6h15l-1.5 9H8z" /><path d="M6 6 5 3H2" /><circle cx="9" cy="20" r="1" /><circle cx="18" cy="20" r="1" /></>),
  champions: icon(<><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z" /><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3" /></>),
}

function Card({ id, title, value, sub, icon: ic, delta }: { id?: string; title: string; value: string; sub?: string; icon: ReactNode; delta?: number | null }) {
  return (
    <Flex data-testid={id} justify="space-between" align="flex-start" p="5" bg="bg.panel" borderRadius="card" boxShadow="card">
      <Box>
        <Text fontSize="sm" color="fg.muted">{title}</Text>
        <Text fontSize="2xl" fontWeight="bold">{value}</Text>
        {sub && <Text fontSize="xs" color="fg.muted">{sub}</Text>}
        {delta !== undefined && <Delta value={delta} />}
      </Box>
      <Flex align="center" justify="center" w="11" h="11" borderRadius="full" color="white" flexShrink={0} bgGradient="to-br" gradientFrom="bar.from" gradientTo="bar.to">
        {ic}
      </Flex>
    </Flex>
  )
}

export function KpiCardsV4({ kpis, championsShare }: { kpis: KpisData; championsShare: { pct: number } | null }) {
  return (
    <SimpleGrid columns={2} gap="4">
      <Card title="Total Pelanggan" value={formatDecimal(String(kpis.customers), { decimals: 0 })} icon={ICONS.customers} delta={kpis.yoy.customersPct} />
      <Card title="Total Revenue" value={formatCompactDecimal(kpis.revenue, { prefix: '£' })} icon={ICONS.revenue} delta={kpis.yoy.revenuePct} />
      <Card title="Rata-rata Nilai Order" value={kpis.avgOrderValue === null ? 'tidak tersedia' : formatDecimal(kpis.avgOrderValue, { prefix: '£' })} icon={ICONS.aov} delta={kpis.yoy.avgOrderValuePct} />
      <Card id="kpi-champions" title="Porsi Revenue Champions" value={championsShare ? `${championsShare.pct.toFixed(1).replace('.', ',')}%` : '–'} sub="pelanggan teridentifikasi" icon={ICONS.champions} />
    </SimpleGrid>
  )
}
