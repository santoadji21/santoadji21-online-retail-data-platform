import { Box, Flex, Text } from '@chakra-ui/react'
import { formatDecimal } from '../../lib/format'
import type { RfmSummaryData } from './rfmTypes'
import { pct1 } from '../../lib/money'
import { activeRows, segmentLook } from './rfmUtil'

const R = 70
const C = 2 * Math.PI * R
const GAP = 30 // ujung bulat menambah ~13 per sisi, jadi celah visual kecil

export function RfmDonut({ rfm, active }: { rfm: RfmSummaryData; active: ReadonlySet<string> }) {
  const on = activeRows(rfm.segments, active)
  const total = on.reduce((s, r) => s + r.customers, 0)
  if (on.length === 0 || total <= 0) {
    return (
      <Flex align="center" justify="center" minH="200px" color="fg.muted" fontSize="sm">
        Tidak ada segmen dipilih
      </Flex>
    )
  }

  let offset = 0
  const arcs = on.map((r) => {
    const fraction = r.customers / total
    const start = offset
    offset += fraction
    return { r, fraction, start }
  })

  return (
    <Flex direction={{ base: 'column', md: 'row' }} align="center" gap="6">
      <Box position="relative" w="200px" h="200px" flexShrink={0}>
        <svg viewBox="0 0 200 200" width="200" height="200" role="img" aria-label="Donat segmen RFM">
          <circle cx="100" cy="100" r="50" fill="none" stroke="var(--chakra-colors-border-subtle)" strokeWidth="1" strokeDasharray="1 5" />
          <g transform="rotate(-90 100 100)">
            {arcs.map(({ r, fraction, start }) => {
              const len = Math.max(fraction * C - GAP, 0.01)
              return (
                <circle
                  key={r.segment}
                  data-arc={r.segment}
                  data-fraction={fraction}
                  cx="100"
                  cy="100"
                  r={R}
                  fill="none"
                  stroke={segmentLook(r.segment).color}
                  strokeWidth="26"
                  strokeLinecap="round"
                  strokeDasharray={`${len} ${C - len}`}
                  strokeDashoffset={-(start * C + GAP / 2)}
                />
              )
            })}
          </g>
        </svg>
        <Flex position="absolute" inset="0" direction="column" align="center" justify="center" pointerEvents="none">
          <Text fontSize="xs" color="fg.muted">Total Pelanggan</Text>
          <Text fontSize="2xl" fontWeight="bold">{formatDecimal(String(total), { decimals: 0 })}</Text>
        </Flex>
      </Box>
      <Flex direction="column" gap="2" flex="1" minW="0">
        {rfm.segments.map((r) => {
          const look = segmentLook(r.segment)
          const isOn = active.has(r.segment)
          return (
            <Flex key={r.segment} data-legend={r.segment} align="center" gap="2" fontSize="sm" style={{ opacity: isOn ? 1 : 0.35 }}>
              <Box w="10px" h="10px" borderRadius="full" flexShrink={0} style={{ background: look.color }} />
              <Text flex="1" truncate>{look.label}</Text>
              <Text fontWeight="medium">{isOn ? pct1((r.customers / total) * 100) : '–'}</Text>
            </Flex>
          )
        })}
      </Flex>
    </Flex>
  )
}
