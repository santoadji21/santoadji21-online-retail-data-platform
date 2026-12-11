import { Box, chakra, Flex, Text } from '@chakra-ui/react'
import { useState } from 'react'
import { useProductCompanionsQuery } from '../../gql/hooks'
import type { DateFilter } from '../../gql/analytics'
import { ratioPct } from '../../lib/basket'
import { formatDecimal } from '../../lib/format'
import { formatCompactDecimal } from '../../lib/format'
import { useLocale, useT } from '../../i18n'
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

/** Produk yang tampil di kartu (delapan teratas); dipakai juga oleh ekspor. */
export const topProductRows = <T,>(rows: readonly T[]): T[] => rows.slice(0, MAX_ROWS)

const COMPANION_LIMIT = 5

/** "Sering dibeli bersama": 5 pendamping teratas produk, memakai filter tanggal Overview (negara diabaikan API). */
export function Companions({ stockCode, filter }: { stockCode: string; filter: DateFilter }) {
  const t = useT()
  const lang = useLocale()
  const q = useProductCompanionsQuery({ stockCode, filter, limit: COMPANION_LIMIT })
  const list = q.data?.productCompanions
  return (
    <Box data-testid="companions" id={`companions-${stockCode}`} px="3" py="2" bg="bg.subtle" borderRadius="chip" mt="1">
      <Text fontSize="xs" fontWeight="semibold" color="fg.muted" mb="1">{t('products.together')}</Text>
      {q.isPending && <Text role="status" fontSize="xs" color="fg.muted">{t('common.loading')}</Text>}
      {q.error && <Text role="alert" fontSize="xs" color="delta.down.fg">{t('common.errorTitle')}</Text>}
      {list && list.length === 0 && <Text data-testid="companions-empty" fontSize="xs" color="fg.muted">{t('products.togetherEmpty')}</Text>}
      {list && list.length > 0 && (
        <Flex as="ul" role="list" direction="column" gap="1" listStyleType="none" p="0" m="0">
          {list.map((c) => (
            <Flex as="li" key={c.stockCode} data-companion={c.stockCode} justify="space-between" gap="3" fontSize="xs" minW="0">
              <Text title={c.name} truncate color="fg.default" fontWeight="medium">{titleCase(c.name)}</Text>
              <Text color="fg.muted" flexShrink={0} style={{ fontVariantNumeric: 'tabular-nums' }}>
                {t('products.togetherItem', { orders: formatDecimal(String(c.pairOrders), { decimals: 0, lang }), pct: ratioPct(c.confidence, lang) })}
              </Text>
            </Flex>
          ))}
        </Flex>
      )}
    </Box>
  )
}

export function TopProducts({ rows, filter = {} }: { rows: readonly ProductRow[]; filter?: DateFilter }) {
  const t = useT()
  const [open, setOpen] = useState<string | null>(null)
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
          const expanded = open === p.stockCode
          return (
            <Flex key={p.stockCode} direction="column" flex="1">
            <chakra.button
              display="flex"
              type="button"
              aria-expanded={expanded}
              aria-controls={expanded ? `companions-${p.stockCode}` : undefined}
              aria-label={t('products.togetherToggle', { name: titleCase(p.description) })}
              onClick={() => setOpen(expanded ? null : p.stockCode)}
              cursor="pointer"
              textAlign="left"
              w="full"
              _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '1px' }}
              data-prow={rank}
              data-medal={m}
              alignItems="center"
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
            </chakra.button>
            {expanded && <Companions stockCode={p.stockCode} filter={filter} />}
            </Flex>
          )
        })}
      </Flex>
      <Text fontSize="xs" color="fg.muted">{t('products.serviceNote')}</Text>
    </Flex>
  )
}
