import { Box, Flex, SimpleGrid, Stat, Text } from '@chakra-ui/react'
import type { KpisQuery } from '../gql/generated'
import { formatDecimal } from '../lib/format'
import { PartialBadge } from './PartialBadge'

const int = (n: number) => formatDecimal(String(n), { decimals: 0 })

export function KpiCards({ kpis }: { kpis: KpisQuery['kpis'] }) {
  const cards: { label: string; value: string }[] = [
    { label: 'Revenue', value: formatDecimal(kpis.revenue, { prefix: '£' }) },
    { label: 'Order', value: int(kpis.orders) },
    { label: 'Unit', value: int(kpis.units) },
    { label: 'Pelanggan', value: int(kpis.customers) },
    { label: 'Rata-rata nilai order', value: kpis.avgOrderValue === null ? 'tidak tersedia' : formatDecimal(kpis.avgOrderValue, { prefix: '£' }) },
  ]
  return (
    <Box>
      <SimpleGrid columns={{ base: 1, sm: 2, lg: 5 }} gap="4">
        {cards.map((c) => (
          <Stat.Root key={c.label} p="4" borderWidth="1px" borderRadius="md">
            <Stat.Label>{c.label}</Stat.Label>
            <Stat.ValueText fontSize="xl">{c.value}</Stat.ValueText>
          </Stat.Root>
        ))}
      </SimpleGrid>
      <Flex mt="3" gap="2" align="center">
        <Text fontSize="sm" color="fg.muted">
          Rentang data: {kpis.dataFrom} s/d {kpis.dataTo}
        </Text>
        {kpis.isPartial && <PartialBadge />}
      </Flex>
    </Box>
  )
}
