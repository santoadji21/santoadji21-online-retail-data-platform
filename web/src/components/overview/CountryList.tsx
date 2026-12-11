import { Box, Flex, Text } from '@chakra-ui/react'
import { useT } from '../../i18n'
import { Flag } from '../Flag'
import { formatCompactDecimal } from '../../lib/format'
import type { CountryRow } from './overviewTypes'
import { DeltaPill } from './DeltaPill'
import { pct1 } from '../../lib/money'

const MAX_ROWS = 8

/** Baris yang tampil: delapan teratas ditambah baris terpilih di luar delapan itu (urutan API). Dipakai juga oleh ekspor. */
export function visibleCountryRows<T extends { country: string }>(rows: readonly T[], selected: readonly string[]): T[] {
  const selKeys = new Set(selected.map((c) => c.toLowerCase()))
  return [...rows.slice(0, MAX_ROWS), ...rows.slice(MAX_ROWS).filter((r) => selKeys.has(r.country.toLowerCase()))]
}

export function CountryList({ rows, selected }: { rows: readonly CountryRow[]; selected: readonly string[] }) {
  const t = useT()
  if (rows.length === 0) {
    return (
      <Flex align="center" justify="center" minH="120px" color="fg.muted" fontSize="sm">
        {t('country.empty')}
      </Flex>
    )
  }
  const hasSel = selected.length > 0
  const selKeys = new Set(selected.map((c) => c.toLowerCase()))
  const shown = visibleCountryRows(rows, selected)
  return (
    <Flex data-testid="country-list" direction="column" gap="2" flex="1">
      {shown.map((r) => {
        const isSel = hasSel && selKeys.has(r.country.toLowerCase())
        const dim = hasSel && !isSel
        return (
          <Flex
            key={r.country}
            data-country={r.country}
            data-selected={isSel ? 'true' : 'false'}
            aria-current={isSel ? 'true' : undefined}
            align="center"
            gap="3"
            flex="1"
            minH="14"
            px="3"
            py="2"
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
              <Text fontSize="xs" color="fg.muted">{t('country.share', { pct: pct1(r.sharePct) })}</Text>
            </Box>
            <Flex direction="column" align="flex-end" gap="1" flexShrink={0}>
              <Text fontSize="xs" color="fg.muted">{t('country.revenue')}</Text>
              <Text fontWeight="bold" fontSize="sm" color="accent.fg">{formatCompactDecimal(r.revenue, { prefix: '£' })}</Text>
            </Flex>
            <DeltaPill value={r.yoyPct} unavailableLabel={t('kpi.deltaNoBaseline')} surface="subtle" />
          </Flex>
        )
      })}
    </Flex>
  )
}
