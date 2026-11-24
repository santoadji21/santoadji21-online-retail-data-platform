import { Box, Flex, Text } from '@chakra-ui/react'
import { formatCompactDecimal } from '../../lib/format'
import { useT } from '../../i18n'
import { titleCase } from '../../lib/titleCase'
import { colorVar } from '../../lib/tokenVar'
import type { ProductRow } from './overviewTypes'
import { centsToDecimal, pct1, toCents } from '../../lib/money'

const MAX_ROWS = 8

function Trophy() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 9H4.5a2.5 2.5 0 010-5H6M18 9h1.5a2.5 2.5 0 000-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0012 0V2z" />
    </svg>
  )
}

const METAL: Record<number, 'gold' | 'silver' | 'bronze'> = { 1: 'gold', 2: 'silver', 3: 'bronze' }
const MIN_H: Record<number, string> = { 1: '190px', 2: '166px', 3: '166px' }

/** Persen bulat (dibulatkan ke bawah) dari sen terhadap acuan, murni BigInt. */
function barPct(cents: bigint, ref: bigint): number {
  if (ref <= 0n || cents <= 0n) return 0
  const p = Number((cents * 100n) / ref)
  return Math.min(100, p)
}

/** Total (BigInt, tepat) dari paling banyak 8 produk teratas; null bila kosong. Dipakai header kartu. */
export function summarizeProducts(rows: readonly ProductRow[]): { totalText: string; count: number } | null {
  const shown = rows.slice(0, MAX_ROWS)
  if (shown.length === 0) return null
  const total = shown.reduce((s, r) => s + toCents(r.revenue), 0n)
  return { totalText: formatCompactDecimal(centsToDecimal(total), { prefix: '£' }), count: shown.length }
}

export function TopProducts({ rows }: { rows: readonly ProductRow[] }) {
  const t = useT()
  if (rows.length === 0) {
    return (
      <Flex align="center" justify="center" minH="120px" color="fg.muted" fontSize="sm">
        {t('products.empty')}
      </Flex>
    )
  }
  const shown = rows.slice(0, MAX_ROWS)
  const top1 = toCents(shown[0].revenue)
  const podium = shown.slice(0, 3).map((p, i) => ({ p, rank: i + 1 }))
  // Urutan tampil 2-1-3: peringkat 1 di tengah.
  const display = [podium[1], podium[0], podium[2]].filter(Boolean)
  const rest = shown.slice(3)

  return (
    <Flex direction="column" gap="4">
      <Box display="grid" gap="2.5" alignItems="end" style={{ gridTemplateColumns: display.length === 3 ? '1fr 1.12fr 1fr' : `repeat(${display.length}, 1fr)` }}>
        {display.map(({ p, rank }) => {
          const m = METAL[rank]
          return (
            <Flex
              key={p.stockCode}
              data-podium={rank}
              direction="column"
              justify="space-between"
              gap="3"
              minW="0"
              px="3.5"
              pt="3.5"
              pb="4"
              borderRadius="20px"
              style={{
                minHeight: MIN_H[rank],
                background: `linear-gradient(160deg, ${colorVar(`podium.${m}.from`)}, ${colorVar(`podium.${m}.to`)})`,
                ...(rank === 1 ? { boxShadow: `0 8px 22px ${colorVar('podium.gold.shadow')}` } : {}),
              }}
            >
              <Flex justify="space-between" align="center">
                <Flex data-podium-icon w="9" h="9" align="center" justify="center" borderRadius="chip" color="white" style={{ background: colorVar(`podium.${m}.icon`) }}>
                  <Trophy />
                </Flex>
                <Text data-podium-number as="span" fontSize="26px" fontWeight="semibold" lineHeight="1" letterSpacing="-0.03em" style={{ color: colorVar(`podium.${m}.number`) }}>{rank}</Text>
              </Flex>
              <Box minW="0">
                <Text
                  title={p.description}
                  fontWeight="semibold"
                  fontSize="13px"
                  lineHeight="1.25"
                  overflow="hidden"
                  style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere' }}
                >
                  {titleCase(p.description)}
                </Text>
                <Text fontWeight="semibold" fontSize="xl" letterSpacing="-0.02em" mt="1.5">{formatCompactDecimal(p.revenue, { prefix: '£' })}</Text>
                <Text fontSize="xs" color="fg.default" mt="px">{t('products.shareOfRevenue', { pct: pct1(p.sharePct) })}</Text>
              </Box>
            </Flex>
          )
        })}
      </Box>

      {rest.length > 0 && (
        <Flex direction="column">
          {rest.map((p, i) => (
            <Flex key={p.stockCode} data-prow={i + 4} align="center" gap="3.5" px="1" py="2" minH="44px" borderTopWidth="1px" borderColor="border.subtle">
              <Text w="28px" fontSize="15px" fontWeight="semibold" color="fg.muted" flexShrink={0} style={{ fontVariantNumeric: 'tabular-nums' }}>{i + 4}</Text>
              <Text
                flex="1"
                minW="0"
                title={p.description}
                fontSize="sm"
                fontWeight="medium"
                whiteSpace="nowrap"
                overflow="hidden"
                textOverflow="ellipsis"
              >
                {titleCase(p.description)}
              </Text>
              <Box w="70px" h="5px" borderRadius="pill" bg="bar.track" flexShrink={0}>
                <Box data-bar h="100%" borderRadius="pill" bg="accent.solid" style={{ width: `${barPct(toCents(p.revenue), top1)}%` }} />
              </Box>
              <Text w="60px" textAlign="right" fontSize="sm" fontWeight="semibold" flexShrink={0} style={{ fontVariantNumeric: 'tabular-nums' }}>{formatCompactDecimal(p.revenue, { prefix: '£' })}</Text>
            </Flex>
          ))}
        </Flex>
      )}

      <Text fontSize="xs" color="fg.muted">{t('products.serviceNote')}</Text>
    </Flex>
  )
}
