import { Box, Flex, Text } from '@chakra-ui/react'
import { formatCompactDecimal } from '../../lib/format'
import { titleCase } from '../../lib/titleCase'
import { colorVar } from '../../lib/tokenVar'
import type { ProductRow } from './overviewTypes'
import { pct1, toCents } from '../../lib/money'

const MAX_ROWS = 8

function Trophy() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" />
      <path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" />
    </svg>
  )
}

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
  return { totalText: formatCompactDecimal(`${total / 100n}.${(total % 100n).toString().padStart(2, '0')}`, { prefix: '£' }), count: shown.length }
}

export function TopProducts({ rows }: { rows: readonly ProductRow[] }) {
  if (rows.length === 0) {
    return (
      <Flex align="center" justify="center" minH="120px" color="fg.muted" fontSize="sm">
        Belum ada data produk untuk periode ini
      </Flex>
    )
  }
  const shown = rows.slice(0, MAX_ROWS)
  const top1 = toCents(shown[0].revenue)
  const podium = shown.slice(0, 3).map((p, i) => ({ p, rank: i + 1 }))
  // Urutan tampil 2-1-3: peringkat 1 di tengah.
  const display = [podium[1], podium[0], podium[2]].filter(Boolean)
  const rest = shown.slice(3)
  const heights: Record<number, string> = { 1: '190px', 2: '165px', 3: '150px' }

  return (
    <Flex direction="column" gap="4">
      <Flex gap="3" align="flex-end">
        {display.map(({ p, rank }) => {
          const first = rank === 1
          return (
            <Flex
              key={p.stockCode}
              data-podium={rank}
              direction="column"
              justify="space-between"
              flex="1"
              minW="0"
              p="3"
              borderRadius="chip"
              bg={first ? undefined : 'bg.subtle'}
              style={{
                minHeight: heights[rank],
                ...(first ? { background: `linear-gradient(160deg, ${colorVar('ly.from')}, ${colorVar('ly.to')})` } : {}),
              }}
            >
              <Flex justify="space-between" align="flex-start">
                <Flex w="32px" h="32px" align="center" justify="center" bg="bg.panel" borderRadius="chip" color="accent.fg">
                  <Trophy />
                </Flex>
                <Text fontSize="2xl" fontWeight="bold" lineHeight="1">{rank}</Text>
              </Flex>
              <Box>
                <Text
                  title={p.description}
                  fontWeight="bold"
                  fontSize="sm"
                  overflow="hidden"
                  style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere' }}
                >
                  {titleCase(p.description)}
                </Text>
                <Text fontWeight="bold" fontSize="md">{formatCompactDecimal(p.revenue, { prefix: '£' })}</Text>
                <Text fontSize="xs" color={first ? 'fg.default' : 'fg.muted'}>{pct1(p.sharePct)} dari revenue</Text>
              </Box>
            </Flex>
          )
        })}
      </Flex>

      {rest.length > 0 && (
        <Flex direction="column" gap="2">
          {rest.map((p, i) => (
            <Flex key={p.stockCode} data-prow={i + 4} align="center" gap="3" p="2" bg="bg.subtle" borderRadius="chip">
              <Text w="20px" fontWeight="bold" color="fg.muted" flexShrink={0}>{i + 4}</Text>
              <Box flex="1" minW="0">
                <Text
                  title={p.description}
                  fontSize="sm"
                  fontWeight="medium"
                  whiteSpace="nowrap"
                  overflow="hidden"
                  textOverflow="ellipsis"
                >
                  {titleCase(p.description)}
                </Text>
                <Box h="6px" mt="1" borderRadius="pill" bg="bg.panel" overflow="hidden">
                  <Box data-bar h="100%" borderRadius="pill" bg="accent.solid" style={{ width: `${barPct(toCents(p.revenue), top1)}%` }} />
                </Box>
              </Box>
              <Text fontSize="sm" fontWeight="bold" flexShrink={0}>{formatCompactDecimal(p.revenue, { prefix: '£' })}</Text>
            </Flex>
          ))}
        </Flex>
      )}

      <Text fontSize="xs" color="fg.muted">Kode ongkir/biaya/voucher disembunyikan dari daftar produk</Text>
    </Flex>
  )
}
