import { Box, Flex, Text } from '@chakra-ui/react'
import { formatCompactDecimal } from '../../lib/format'
import { useT } from '../../i18n'
import { titleCase } from '../../lib/titleCase'
import { colorVar } from '../../lib/tokenVar'
import type { ProductRow } from './overviewTypes'
import { centsToDecimal, pct1, toCents } from '../../lib/money'

const MAX_ROWS = 8

const METAL: Record<number, 'gold' | 'silver' | 'bronze'> = { 1: 'gold', 2: 'silver', 3: 'bronze' }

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

  return (
    <Flex direction="column" gap="2" flex="1">
      {/* Satu gaya baris untuk peringkat 1-8 (selaras daftar negara); 1-3 hanya diberi lencana logam. */}
      <Flex data-testid="product-list" direction="column" gap="2" flex="1">
        {shown.map((p, i) => {
          const rank = i + 1
          const m = METAL[rank]
          return (
            <Flex
              key={p.stockCode}
              data-prow={rank}
              data-medal={m}
              align="center"
              gap="3"
              flex="1"
              minH="14"
              px="3"
              py="2"
              bg="bg.subtle"
              borderRadius="chip"
            >
              <Flex
                data-rank-badge
                w="9"
                h="9"
                flexShrink={0}
                align="center"
                justify="center"
                borderRadius="chip"
                fontSize="sm"
                fontWeight="bold"
                bg={m ? undefined : 'bg.panel'}
                color={m ? 'white' : 'fg.muted'}
                style={{ fontVariantNumeric: 'tabular-nums', ...(m ? { background: colorVar(`podium.${m}.icon`) } : {}) }}
              >
                {rank}
              </Flex>
              <Box flex="1" minW="0">
                <Text
                  title={p.description}
                  fontSize="sm"
                  fontWeight="bold"
                  whiteSpace="nowrap"
                  overflow="hidden"
                  textOverflow="ellipsis"
                >
                  {titleCase(p.description)}
                </Text>
                <Text fontSize="xs" color="fg.muted">{t('products.shareOfRevenue', { pct: pct1(p.sharePct) })}</Text>
              </Box>
              <Box w="70px" h="5px" borderRadius="pill" bg="bar.track" flexShrink={0}>
                <Box data-bar h="100%" borderRadius="pill" bg="accent.solid" style={{ width: `${barPct(toCents(p.revenue), top1)}%` }} />
              </Box>
              <Text w="60px" textAlign="right" fontSize="sm" fontWeight="bold" color="accent.fg" flexShrink={0} style={{ fontVariantNumeric: 'tabular-nums' }}>{formatCompactDecimal(p.revenue, { prefix: '£' })}</Text>
            </Flex>
          )
        })}
      </Flex>
      <Text fontSize="xs" color="fg.muted">{t('products.serviceNote')}</Text>
    </Flex>
  )
}
