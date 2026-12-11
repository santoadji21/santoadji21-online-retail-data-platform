import { Box, chakra, Flex, Heading, Text } from '@chakra-ui/react'
import { IconSearch } from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import { useLocale, useT } from '../../i18n'
import { dqTable } from '../../lib/export/adapters/pipeline'
import { ExportMenu } from '../export/ExportMenu'
import { DqTable, type DqRow } from '../DqTable'

type Filter = 'ALL' | 'PASS' | 'FAIL'
const FILTERS: readonly Filter[] = ['ALL', 'PASS', 'FAIL']
const Btn = chakra('button')

/** Cincin skor: lingkaran SVG dengan busur sebesar persen lulus. Warna lewat token; teks di tengah. */
function ScoreRing({ pct, bad }: { pct: number; bad: boolean }) {
  const r = 19
  const c = 2 * Math.PI * r
  return (
    <Box position="relative" w="16" h="16" flexShrink={0} color={bad ? 'delta.down.fg' : 'delta.up.fg'} data-testid="dq-ring">
      <chakra.svg viewBox="0 0 48 48" w="full" h="full" style={{ transform: 'rotate(-90deg)' }} aria-hidden="true">
        <circle cx="24" cy="24" r={r} fill="none" strokeWidth="5" style={{ stroke: 'var(--chakra-colors-ring-track)' }} />
        <circle cx="24" cy="24" r={r} fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeDasharray={`${(c * pct) / 100} ${c}`} />
      </chakra.svg>
      <Flex position="absolute" inset="0" align="center" justify="center" fontSize="13px" fontWeight="semibold" color="fg.default">{pct}%</Flex>
    </Box>
  )
}

/** Bagian kualitas data: cincin skor, ringkasan, tab saring (Semua/Lulus/Gagal), kolom cari, dan tabel hasil. */
export function DqSection({ rows, pass, fail, other, otherRunNote }: { rows: DqRow[]; pass: number; fail: number; other: number; otherRunNote?: string }) {
  const t = useT()
  const lang = useLocale()
  const [filter, setFilter] = useState<Filter>('ALL')
  const [query, setQuery] = useState('')
  const pct = rows.length === 0 ? 0 : Math.round((pass / rows.length) * 100)
  const counts: Record<Filter, number> = { ALL: rows.length, PASS: pass, FAIL: fail }
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows.filter((r) => (filter === 'ALL' || r.status === filter) && (q === '' || r.checkName.toLowerCase().includes(q)))
  }, [rows, filter, query])

  return (
    <Flex as="section" aria-label={t('pipeline.dqSection')} direction="column" gap="4" p={{ base: '5', md: '6' }} borderRadius="card" bg="bg.panel" boxShadow="card">
      <Flex justify="space-between" align="center" wrap="wrap" gap="4">
        <Flex align="center" gap="4" minW="0">
          <ScoreRing pct={pct} bad={fail > 0} />
          <Box minW="0">
            <Heading as="h2" fontSize="lg" fontWeight="semibold" color="fg.default">{t('pipeline.dqHeading')}</Heading>
            <Text data-testid="dq-summary" fontSize="13px" color="fg.muted">
              {t('pipeline.dqSummary', { runId: rows[0].runId, pass, fail, other: other > 0 ? t('pipeline.dqOther', { n: other }) : '' })}
            </Text>
          </Box>
        </Flex>
        <Flex gap="2.5" wrap="wrap" align="center">
          <ExportMenu disabled={shown.length === 0} getTable={() => dqTable(shown, { lang })} />
          <Flex role="group" aria-label={t('pipeline.filterLabel')} data-testid="dq-filter" gap="1" p="1" borderRadius="pill" bg="bg.subtle">
            {FILTERS.map((f) => {
              const on = f === filter
              return (
                <Btn
                  key={f}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setFilter(f)}
                  h="8"
                  px="3.5"
                  borderRadius="pill"
                  fontSize="13px"
                  cursor="pointer"
                  bg={on ? 'blue.subtle' : 'transparent'}
                  color={on ? 'blue.fg' : 'fg.muted'}
                  fontWeight={on ? 'semibold' : 'normal'}
                  _hover={{ bg: on ? 'blue.subtle' : 'bg.muted' }}
                  _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '1px' }}
                >
                  {t(`pipeline.filter${f === 'ALL' ? 'All' : f === 'PASS' ? 'Pass' : 'Fail'}` as const, { n: counts[f] })}
                </Btn>
              )
            })}
          </Flex>
          <Flex as="label" align="center" gap="2" h="9" w={{ base: 'full', sm: '48' }} px="3.5" borderRadius="pill" bg="bg.subtle" color="fg.muted" css={{ '&:focus-within': { outline: '2px solid var(--chakra-colors-accent-solid)', outlineOffset: '1px' } }}>
            <IconSearch size={15} stroke={1.8} aria-hidden="true" />
            <chakra.input
              data-testid="dq-search"
              value={query}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)}
              placeholder={t('pipeline.searchPlaceholder')}
              aria-label={t('pipeline.searchLabel')}
              flex="1"
              minW="0"
              bg="transparent"
              color="fg.default"
              fontSize="13px"
              border="0"
              outline="none"
              css={{ '&::placeholder': { color: 'var(--chakra-colors-fg-muted)' } }}
            />
          </Flex>
        </Flex>
      </Flex>
      {otherRunNote && <Text color="fg.muted" fontSize="sm">{otherRunNote}</Text>}
      {shown.length === 0 ? <Text data-testid="dq-nomatch" color="fg.muted" textAlign="center" py="6">{t('pipeline.noMatch')}</Text> : <DqTable rows={shown} />}
    </Flex>
  )
}
