import { Box, Flex, Text } from '@chakra-ui/react'
import { Flag } from '../Flag'
import { formatCompactDecimal } from '../../lib/format'
import type { CountryRow } from './overviewTypes'
import { pct1 } from './rfmUtil'

const MAX_ROWS = 8

function Delta({ yoy }: { yoy: number | null }) {
  if (yoy === null || !Number.isFinite(yoy)) {
    return (
      <Box data-delta="none" px="2" py="0.5" borderRadius="pill" bg="bg.panel" color="fg.muted" fontSize="xs" fontWeight="semibold">
        –
      </Box>
    )
  }
  const up = yoy >= 0
  return (
    <Box
      data-delta={up ? 'up' : 'down'}
      px="2"
      py="0.5"
      borderRadius="pill"
      bg={up ? 'delta.up.bg' : 'delta.down.bg'}
      color={up ? 'delta.up.fg' : 'delta.down.fg'}
      fontSize="xs"
      fontWeight="semibold"
      whiteSpace="nowrap"
    >
      {up ? '▲' : '▼'} {pct1(Math.abs(yoy))}
    </Box>
  )
}

export function CountryList({ rows, selected }: { rows: readonly CountryRow[]; selected: readonly string[] }) {
  if (rows.length === 0) {
    return (
      <Flex align="center" justify="center" minH="120px" color="fg.muted" fontSize="sm">
        Belum ada data negara untuk periode ini
      </Flex>
    )
  }
  const hasSel = selected.length > 0
  return (
    <Flex direction="column" gap="2">
      {rows.slice(0, MAX_ROWS).map((r) => {
        const dim = hasSel && !selected.includes(r.country)
        return (
          <Flex
            key={r.country}
            data-country={r.country}
            align="center"
            gap="3"
            p="3"
            bg="bg.subtle"
            borderRadius="chip"
            style={{ opacity: dim ? 0.35 : 1 }}
          >
            <Flex w="44px" h="44px" flexShrink={0} align="center" justify="center" bg="bg.panel" borderRadius="chip">
              <Flag country={r.country} size={28} />
            </Flex>
            <Box flex="1" minW="0">
              <Text
                title={r.country}
                fontWeight="bold"
                fontSize="sm"
                whiteSpace="nowrap"
                overflow="hidden"
                textOverflow="ellipsis"
              >
                {r.country}
              </Text>
              <Text fontSize="xs" color="fg.muted">Porsi : {pct1(r.sharePct)}</Text>
            </Box>
            <Flex direction="column" align="flex-end" gap="1" flexShrink={0}>
              <Text fontSize="xs" color="fg.muted">Revenue</Text>
              <Text fontWeight="bold" fontSize="sm" color="accent.fg">{formatCompactDecimal(r.revenue, { prefix: '£' })}</Text>
            </Flex>
            <Delta yoy={r.yoyPct} />
          </Flex>
        )
      })}
    </Flex>
  )
}
