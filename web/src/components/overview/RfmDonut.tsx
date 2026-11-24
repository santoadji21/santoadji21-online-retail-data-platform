import { Box, Flex, Text } from '@chakra-ui/react'
import { useT } from '../../i18n'
import { formatDecimal } from '../../lib/format'
import type { RfmSummaryData } from './rfmTypes'
import { pct1 } from '../../lib/money'
import { segmentLabel } from '../../lib/rfm'
import { activeRows, segmentColor } from './rfmUtil'

const R = 82
const C = 2 * Math.PI * R
const GAP = 40 // ujung bulat menambah ~12 per sisi, sisa celah visual ~16
const MAX_GAP_SHARE = 0.25 // celah tak boleh lebih dari 25% panjang busurnya sendiri

/** Celah per busur: GAP tetap, tapi dibatasi 25% panjang busur supaya segmen kecil tidak hilang. */
export const arcGap = (arcLength: number) => Math.min(GAP, arcLength * MAX_GAP_SHARE)

export function RfmDonut({ rfm, active }: { rfm: RfmSummaryData; active: ReadonlySet<string> }) {
  const t = useT()
  const on = activeRows(rfm.segments, active)
  const total = on.reduce((s, r) => s + r.customers, 0)
  if (on.length === 0 || total <= 0) {
    return (
      <Flex align="center" justify="center" minH="200px" color="fg.muted" fontSize="sm">
        {t('rfm.noneSelected')}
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
    <Flex direction="column" align="center" gap="5">
      <Box position="relative" w="100%" maxW="260px" aspectRatio="1" flexShrink={0}>
        <svg viewBox="0 0 200 200" width="100%" height="100%" role="img" aria-label={t('rfm.donutLabel')}>
          <circle cx="100" cy="100" r="44" fill="none" stroke="var(--chakra-colors-border-subtle)" strokeWidth="1" strokeDasharray="1 5" />
          <circle data-ring="dotted" aria-hidden="true" cx="100" cy="100" r="62" fill="none" stroke="var(--chakra-colors-border-subtle)" strokeWidth="6" strokeDasharray="2 5.2" />
          <g transform="rotate(-90 100 100)">
            {arcs.map(({ r, fraction, start }) => {
              const gap = arcGap(fraction * C)
              const len = Math.max(fraction * C - gap, 0.01)
              return (
                <circle
                  key={r.segment}
                  data-arc={r.segment}
                  data-fraction={fraction}
                  data-len={len}
                  data-gap={gap}
                  cx="100"
                  cy="100"
                  r={R}
                  fill="none"
                  stroke={segmentColor(r.segment)}
                  strokeWidth="24"
                  strokeLinecap="round"
                  strokeDasharray={`${len} ${C - len}`}
                  strokeDashoffset={-(start * C + gap / 2)}
                />
              )
            })}
          </g>
        </svg>
        <Flex position="absolute" inset="0" direction="column" align="center" justify="center" pointerEvents="none">
          <Text fontSize="xs" color="fg.muted">{t('rfm.totalCustomers')}</Text>
          <Text fontSize="2xl" fontWeight="bold">{formatDecimal(String(total), { decimals: 0 })}</Text>
        </Flex>
      </Box>
      <Flex direction="column" w="100%">
        {rfm.segments.map((r) => {
          const isOn = active.has(r.segment)
          return (
            <Flex key={r.segment} data-legend={r.segment} align="center" gap="3" py="3" fontSize="md" borderBottomWidth="1px" borderColor="border.subtle" style={{ opacity: isOn ? 1 : 0.35 }}>
              <Box w="14px" h="14px" borderRadius="full" flexShrink={0} style={{ background: segmentColor(r.segment) }} />
              <Text flex="1">{segmentLabel(t, r.segment)}</Text>
              <Text fontWeight="medium">{isOn ? pct1((r.customers / total) * 100) : '–'}</Text>
            </Flex>
          )
        })}
      </Flex>
    </Flex>
  )
}
