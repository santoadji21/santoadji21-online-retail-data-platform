import { Box, chakra, Flex, Text } from '@chakra-ui/react'
import { IconSearch } from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import type { AcquisitionGrain } from '../../gql/customers'
import { useLocale, useT } from '../../i18n'
import { formatDecimal } from '../../lib/format'
import { acquisitionTable } from '../../lib/export/adapters/customers'
import { ExportMenu } from '../export/ExportMenu'
import { useFiltersStore } from '../../state/filters'
import { peakPeriod, periodLabel, totalNew, type PeriodRow } from '../../lib/customers'

const NUM = { fontVariantNumeric: 'tabular-nums' } as const
const GRAINS: readonly AcquisitionGrain[] = ['MONTH', 'QUARTER']
type Filter = 'ALL' | 'FULL' | 'PARTIAL'
const FILTERS: readonly Filter[] = ['ALL', 'FULL', 'PARTIAL']
// Lebar kolom: periode, baru, returning, aktif, komposisi. Minimal 680 px lalu bergulir sendiri di layar sempit.
const COLS = 'minmax(0, 1.3fr) 100px 100px 100px minmax(160px, 2fr)'

const Btn = chakra('button')

/** Garis tren kecil (SVG) dari deret nilai; warna lewat `currentColor` agar mengikuti token. */
function Sparkline({ values, w = 92, h = 30 }: { values: readonly number[]; w?: number; h?: number }) {
  if (values.length < 2) return null
  const max = Math.max(...values)
  const min = Math.min(...values)
  const span = max - min || 1
  const pad = 2
  const pts = values.map((v, i) => [pad + (i / (values.length - 1)) * (w - pad * 2), pad + (1 - (v - min) / span) * (h - pad * 2)] as const)
  const d = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  return (
    <chakra.svg data-testid="acq-spark" aria-hidden="true" width={w} height={h} viewBox={`0 0 ${w} ${h}`} color="accent.solid" flexShrink={0}>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </chakra.svg>
  )
}

function Stat({ label, value, hint, testId, spark }: { label: string; value: string; hint: string; testId: string; spark?: readonly number[] }) {
  return (
    <Flex data-testid={testId} align="center" justify="space-between" gap="3" px="5" py="4" minW="0" borderLeftWidth={{ base: '0', md: '1px' }} borderTopWidth={{ base: '1px', md: '0' }} borderColor="border.subtle" css={{ '&:first-of-type': { borderLeftWidth: 0, borderTopWidth: 0 } }}>
      <Box minW="0">
        <Text fontSize="13px" color="fg.muted">{label}</Text>
        <Text fontSize="2xl" fontWeight="semibold" color="fg.default" lineHeight="1.25" mt="0.5" style={NUM}>{value}</Text>
        <Text fontSize="12px" color="fg.muted" mt="0.5">{hint}</Text>
      </Box>
      {spark && <Sparkline values={spark} />}
    </Flex>
  )
}

function Swatch({ token, opacity = 1 }: { token: string; opacity?: number }) {
  return <Box as="span" aria-hidden w="10px" h="10px" borderRadius="2px" bg={token} flexShrink={0} style={{ opacity }} />
}

/**
 * Pelanggan baru dan returning per periode, tata letak ala "run history": strip ringkasan berbingkai (dengan garis tren),
 * tab penyaring bergaya pil berisi hitungan, kolom cari, dan daftar baris yang lega dengan batang komposisi.
 */
export function AcquisitionSection({ rows, grain, onGrain, dataFrom, dataTo }: {
  rows: readonly PeriodRow[]
  grain: AcquisitionGrain
  onGrain: (g: AcquisitionGrain) => void
  dataFrom: string
  dataTo: string
}) {
  const t = useT()
  const lang = useLocale()
  const [filter, setFilter] = useState<Filter>('ALL')
  const [query, setQuery] = useState('')
  const from = useFiltersStore((s) => s.from)
  const to = useFiltersStore((s) => s.to)
  const countries = useFiltersStore((s) => s.countries)
  const n = (v: number) => formatDecimal(String(v), { decimals: 0, lang })
  const label = (p: string) => periodLabel(p, grain, (year, q) => t('customers.acq.quarterLabel', { year, q }))
  const peak = peakPeriod(rows)
  const max = rows.reduce((m, r) => Math.max(m, r.newCustomers + r.returningCustomers), 0)
  const count = (f: Filter) => (f === 'ALL' ? rows.length : rows.filter((r) => r.partial === (f === 'PARTIAL')).length)
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows.filter((r) => (filter === 'ALL' || r.partial === (filter === 'PARTIAL')) && (q === '' || label(r.periodStart).toLowerCase().includes(q) || r.periodStart.includes(q)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, filter, query, grain, lang])
  const headCell = { fontSize: '13px', color: 'fg.muted', fontWeight: 'normal' } as const

  return (
    <Flex as="section" aria-labelledby="cust-acq-h" data-testid="acq-section" direction="column" gap="5" minW="0">
      <Flex justify="space-between" align="flex-start" gap="4" wrap="wrap">
        <Box minW="0" maxW="70ch">
          <Text as="h2" id="cust-acq-h" fontSize="xl" fontWeight="semibold" color="fg.default">{t('customers.acq.title')}</Text>
          <Text color="fg.muted" fontSize="sm" mt="1">{t('customers.acq.sub')}</Text>
        </Box>
        <Flex align="center" gap="3" wrap="wrap">
        <ExportMenu
          disabled={shown.length === 0}
          getTable={() => acquisitionTable(shown, { lang, from, to, countries, dataFrom, dataTo, grain, label })}
        />
        <Flex data-testid="acq-grain" role="group" aria-label={t('customers.acq.grain')} gap="1" p="1" borderRadius="pill" bg="bg.subtle">
          {GRAINS.map((g) => {
            const on = g === grain
            return (
              <Btn
                key={g}
                type="button"
                aria-pressed={on}
                onClick={() => onGrain(g)}
                h="8"
                px="4"
                borderRadius="pill"
                fontSize="sm"
                cursor="pointer"
                bg={on ? 'blue.subtle' : 'transparent'}
                color={on ? 'blue.fg' : 'fg.muted'}
                fontWeight={on ? 'semibold' : 'normal'}
                _hover={{ bg: on ? 'blue.subtle' : 'bg.muted' }}
                _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '1px' }}
              >
                {t(g === 'MONTH' ? 'customers.acq.month' : 'customers.acq.quarter')}
              </Btn>
            )
          })}
        </Flex>
        </Flex>
      </Flex>

      {rows.length === 0 ? (
        <Text data-testid="acq-empty" color="fg.muted">{t('customers.acq.empty')}</Text>
      ) : (
        <>
          <Flex data-testid="acq-stats" direction={{ base: 'column', md: 'row' }} borderWidth="1px" borderColor="border.subtle" borderRadius="16px" bg="bg.panel" overflow="hidden" css={{ '& > *': { flex: '1 1 0' } }}>
            <Stat testId="stat-total-new" label={t('customers.acq.statTotal')} value={n(totalNew(rows))} hint={t('customers.acq.statTotalHint')} spark={rows.map((r) => r.newCustomers)} />
            <Stat testId="stat-peak" label={t('customers.acq.statPeak')} value={peak ? label(peak.periodStart) : '–'} hint={peak ? t('customers.acq.statPeakHint', { n: n(peak.newCustomers) }) : ''} />
            <Stat testId="stat-periods" label={t('customers.acq.statPeriods')} value={n(rows.length)} hint={t('customers.acq.statPeriodsHint')} />
          </Flex>

          <Flex justify="space-between" align="center" gap="3" wrap="wrap">
            <Flex data-testid="acq-filter" role="group" aria-label={t('customers.acq.filterLabel')} gap="1" p="1" borderRadius="pill" bg="bg.subtle" maxW="full" overflowX="auto">
              {FILTERS.map((f) => {
                const on = f === filter
                return (
                  <Btn
                    key={f}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setFilter(f)}
                    h="9"
                    px="4"
                    display="inline-flex"
                    alignItems="center"
                    gap="2"
                    borderRadius="pill"
                    fontSize="sm"
                    fontWeight={on ? 'semibold' : 'normal'}
                    whiteSpace="nowrap"
                    cursor="pointer"
                    bg={on ? 'blue.subtle' : 'transparent'}
                    color={on ? 'blue.fg' : 'fg.muted'}
                    _hover={{ bg: on ? 'blue.subtle' : 'bg.muted' }}
                    _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '1px' }}
                  >
                    {t(`customers.acq.filter${f}` as const)}
                    <Text as="span" fontSize="13px" fontWeight="normal" color="fg.muted" style={NUM}>{count(f)}</Text>
                  </Btn>
                )
              })}
            </Flex>
            <Flex as="label" align="center" gap="2.5" h="10" w={{ base: 'full', sm: '72' }} px="4" borderRadius="pill" borderWidth="1px" borderColor="border.subtle" bg="bg.panel" color="fg.muted" css={{ '&:focus-within': { outline: '2px solid var(--chakra-colors-accent-solid)', outlineOffset: '1px' } }}>
              <IconSearch size={16} stroke={1.8} aria-hidden="true" />
              <chakra.input
                data-testid="acq-search"
                value={query}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)}
                placeholder={t('customers.acq.searchPlaceholder')}
                aria-label={t('customers.acq.searchLabel')}
                flex="1"
                minW="0"
                bg="transparent"
                color="fg.default"
                fontSize="sm"
                border="0"
                outline="none"
                css={{ '&::placeholder': { color: 'var(--chakra-colors-fg-muted)' } }}
              />
            </Flex>
          </Flex>

          <Flex gap="4" fontSize="13px" color="fg.muted" data-testid="acq-legend">
            <Flex as="span" align="center" gap="1.5"><Swatch token="accent.solid" />{t('customers.acq.legendNew')}</Flex>
            <Flex as="span" align="center" gap="1.5"><Swatch token="fg.muted" opacity={0.45} />{t('customers.acq.legendReturning')}</Flex>
          </Flex>

          <Box overflowX="auto" borderTopWidth="1px" borderColor="border.subtle">
            <Box data-testid="acq-table" role="table" aria-label={t('customers.acq.chartLabel')} minW="680px">
              <Box role="row" display="grid" alignItems="center" h="10" px="3.5" style={{ gridTemplateColumns: COLS }}>
                <Text role="columnheader" {...headCell}>{t('customers.acq.col.period')}</Text>
                <Text role="columnheader" {...headCell} textAlign="right">{t('customers.acq.col.new')}</Text>
                <Text role="columnheader" {...headCell} textAlign="right">{t('customers.acq.col.returning')}</Text>
                <Text role="columnheader" {...headCell} textAlign="right">{t('customers.acq.col.active')}</Text>
                <Text role="columnheader" {...headCell} pl="6">{t('customers.acq.col.mix')}</Text>
              </Box>
              {shown.length === 0 && <Text data-testid="acq-nomatch" px="3.5" py="6" color="fg.muted" fontSize="sm">{t('customers.acq.noMatch')}</Text>}
              {shown.map((r) => (
                <Box
                  key={r.periodStart}
                  role="row"
                  data-period={r.periodStart}
                  data-partial={r.partial ? '' : undefined}
                  display="grid"
                  alignItems="center"
                  h="14"
                  px="3.5"
                  borderRadius="16px"
                  _hover={{ bg: 'bg.subtle' }}
                  style={{ gridTemplateColumns: COLS }}
                >
                  <Flex role="cell" align="center" gap="3.5" minW="0">
                    <Box as="i" aria-hidden w="2.5" h="2.5" borderRadius="full" flexShrink={0} bg={r.partial ? 'rfm.attention' : 'rfm.champions'} />
                    <Box minW="0">
                      <Text fontSize="15px" fontWeight="medium" color="fg.default" whiteSpace="nowrap" style={NUM}>
                        {label(r.periodStart)}
                        {r.partial && (
                          <Text as="span" ml="2" px="1.5" borderRadius="pill" bg="bg.subtle" borderWidth="1px" borderColor="grid.line" fontSize="11px" fontWeight="normal" color="fg.muted" title={t('customers.acq.partialTitle', { to: dataTo })}>
                            {t('customers.acq.partial')}
                          </Text>
                        )}
                      </Text>
                    </Box>
                  </Flex>
                  <Text role="cell" textAlign="right" fontSize="15px" fontWeight="semibold" color="fg.default" style={NUM}>{n(r.newCustomers)}</Text>
                  <Text role="cell" textAlign="right" fontSize="15px" color="fg.muted" style={NUM}>{n(r.returningCustomers)}</Text>
                  <Text role="cell" textAlign="right" fontSize="15px" color="fg.muted" style={NUM}>{n(r.newCustomers + r.returningCustomers)}</Text>
                  <Box role="cell" pl="6">
                    <Flex h="14px" role="img" aria-label={`${t('customers.acq.col.new')} ${n(r.newCustomers)}, ${t('customers.acq.col.returning')} ${n(r.returningCustomers)}`} style={{ width: `${max > 0 ? ((r.newCustomers + r.returningCustomers) / max) * 100 : 0}%` }} minW="2px" borderRadius="999px" overflow="hidden">
                      <Box data-bar="new" bg="accent.solid" style={{ flex: r.newCustomers }} />
                      <Box data-bar="returning" bg="fg.muted" style={{ flex: r.returningCustomers, opacity: 0.45 }} />
                    </Flex>
                  </Box>
                </Box>
              ))}
            </Box>
          </Box>

          <Flex direction="column" gap="1" fontSize="13px" color="fg.muted" data-testid="acq-notes">
            <Text>{t('customers.acq.noteReturning')}</Text>
            <Text>{t('customers.acq.noteFirst', { from: dataFrom })}</Text>
          </Flex>
        </>
      )}
    </Flex>
  )
}
