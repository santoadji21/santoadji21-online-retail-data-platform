import { Box, chakra, Flex, Text } from '@chakra-ui/react'
import { useMemo, useState } from 'react'
import { useRfmSnapshotsQuery, useSegmentTransitionsQuery } from '../../gql/hooks'
import type { SegmentTransitions, SnapshotInfo } from '../../gql/analytics'
import { useT, type TFunction } from '../../i18n'
import { formatDecimal } from '../../lib/format'
import { pct1 } from '../../lib/money'
import { segmentLabel } from '../../lib/rfm'
import { AnalyticsCard } from './AnalyticsCard'

export const NEW_ENTRANT = 'NEW_ENTRANT'

/** Tingkat intensitas 0..4 dari porsi sel terhadap barisnya (0 = tanpa aliran). */
export function intensityStep(count: number, rowTotal: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0 || rowTotal <= 0) return 0
  const share = count / rowTotal
  if (share < 0.1) return 1
  if (share < 0.25) return 2
  if (share < 0.5) return 3
  return 4
}

const num = (n: number) => formatDecimal(String(n), { decimals: 0 })

export const snapshotLabel = (t: TFunction, s: SnapshotInfo) => t('analytics.mx.snapshotOption', { year: s.retailYear, q: s.retailQuarter, date: s.snapshotDate })

function stateLabel(t: TFunction, name: string) {
  return name === NEW_ENTRANT ? t('analytics.mx.notYet') : segmentLabel(t, name)
}

export function TransitionMatrix({ data }: { data: SegmentTransitions }) {
  const t = useT()
  // API menyertakan NEW_ENTRANT di `segments`; ia hanya valid sebagai asal (baris), tidak pernah sebagai tujuan.
  const cols = data.segments.filter((c) => c !== NEW_ENTRANT)
  const rows = [NEW_ENTRANT, ...cols]
  const flow = new Map<string, number>()
  for (const f of data.flows) flow.set(`${f.from}|${f.to}`, (flow.get(`${f.from}|${f.to}`) ?? 0) + f.customers)
  const rowTotal = (r: string) => cols.reduce((s, c) => s + (flow.get(`${r}|${c}`) ?? 0), 0)
  const colTotal = (c: string) => rows.reduce((s, r) => s + (flow.get(`${r}|${c}`) ?? 0), 0)
  const grand = cols.reduce((s, c) => s + colTotal(c), 0)
  const th = { px: '2', py: '2', textAlign: 'right' as const, fontWeight: 'semibold', fontSize: 'xs', color: 'fg.muted' }

  return (
    <Box overflowX="auto" data-testid="matrix-scroll" tabIndex={0} role="region" aria-label={t('analytics.mx.table')} borderRadius="chip" _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '2px' }}>
      <chakra.table w="100%" minW="560px" fontSize="sm" css={{ borderCollapse: 'separate', borderSpacing: '3px' }}>
        <thead>
          <tr>
            <chakra.th {...th} textAlign="left">{t('analytics.mx.rowHead')}</chakra.th>
            {cols.map((c) => (
              <chakra.th key={c} scope="col" {...th}>{stateLabel(t, c)}</chakra.th>
            ))}
            <chakra.th scope="col" {...th}>{t('analytics.mx.total')}</chakra.th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const total = rowTotal(r)
            return (
              <tr key={r}>
                <chakra.th scope="row" px="2" py="2" textAlign="left" fontWeight="medium" fontSize="sm" color="fg.default">{stateLabel(t, r)}</chakra.th>
                {cols.map((c) => {
                  const n = flow.get(`${r}|${c}`) ?? 0
                  const step = intensityStep(n, total)
                  const share = total > 0 ? (n / total) * 100 : 0
                  return (
                    <chakra.td
                      key={c}
                      data-cell={`${r}|${c}`}
                      data-step={step}
                      aria-label={t('analytics.mx.cell', { from: stateLabel(t, r), to: stateLabel(t, c), n: num(n), pct: pct1(share) })}
                      px="2"
                      py="2"
                      textAlign="right"
                      borderRadius="chip"
                      bg={step === 0 ? 'bg.subtle' : `matrix.${step}`}
                      color={step === 0 ? 'fg.muted' : `matrixOn.${step}`}
                      fontWeight={step >= 3 ? 'semibold' : 'normal'}
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                    >
                      {num(n)}
                    </chakra.td>
                  )
                })}
                <chakra.td data-row-total={r} px="2" py="2" textAlign="right" fontWeight="semibold" color="fg.default" style={{ fontVariantNumeric: 'tabular-nums' }}>{num(total)}</chakra.td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr>
            <chakra.th scope="row" px="2" py="2" textAlign="left" fontWeight="semibold" fontSize="sm" color="fg.default">{t('analytics.mx.total')}</chakra.th>
            {cols.map((c) => (
              <chakra.td key={c} data-col-total={c} px="2" py="2" textAlign="right" fontWeight="semibold" color="fg.default" style={{ fontVariantNumeric: 'tabular-nums' }}>{num(colTotal(c))}</chakra.td>
            ))}
            <chakra.td data-grand-total px="2" py="2" textAlign="right" fontWeight="semibold" color="fg.default" style={{ fontVariantNumeric: 'tabular-nums' }}>{num(grand)}</chakra.td>
          </tr>
        </tfoot>
      </chakra.table>
    </Box>
  )
}

function SnapshotSelect({ label, value, onChange, snapshots, testId }: { label: string; value: string; onChange: (v: string) => void; snapshots: SnapshotInfo[]; testId: string }) {
  const t = useT()
  return (
    <Flex direction="column" gap="1" minW="0">
      <Text as="label" fontSize="xs" color="fg.muted">
        {label}
        <chakra.select
          data-testid={testId}
          value={value}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)}
          display="block"
          mt="1"
          maxW="100%"
          px="3"
          py="1.5"
          borderRadius="chip"
          borderWidth="1px"
          borderColor="border.subtle"
          bg="bg.subtle"
          color="fg.default"
          fontSize="sm"
          cursor="pointer"
        >
          {snapshots.map((s) => (
            <option key={s.snapshotDate} value={s.snapshotDate}>{snapshotLabel(t, s)}</option>
          ))}
        </chakra.select>
      </Text>
    </Flex>
  )
}

export function TransitionCard() {
  const t = useT()
  const snaps = useRfmSnapshotsQuery()
  const sorted = useMemo(() => [...(snaps.data?.rfmSnapshots ?? [])].sort((a, b) => a.snapshotDate.localeCompare(b.snapshotDate)), [snaps.data])
  // Bawaan = dua potret terakhir; pilihan pengguna menimpanya.
  const [pickFrom, setPickFrom] = useState<string | null>(null)
  const [pickTo, setPickTo] = useState<string | null>(null)
  const defFrom = sorted.length >= 2 ? sorted[sorted.length - 2].snapshotDate : null
  const defTo = sorted.length >= 2 ? sorted[sorted.length - 1].snapshotDate : null
  const from = pickFrom ?? defFrom
  const to = pickTo ?? defTo
  const valid = Boolean(from && to && from < to)
  const q = useSegmentTransitionsQuery(valid ? from : null, valid ? to : null)
  const data = valid ? q.data?.segmentTransitions : undefined
  const tooFew = !snaps.isPending && !snaps.error && sorted.length < 2

  return (
    <AnalyticsCard
      testId="analytics-transitions"
      title={t('analytics.mx.title')}
      sub={t('analytics.mx.sub')}
      isLoading={snaps.isPending}
      error={snaps.error}
      onRetry={() => void snaps.refetch()}
      isNull={false}
    >
      {tooFew ? (
        <Text data-testid="analytics-transitions-empty" color="fg.muted" py="6">{t('analytics.mx.needTwo')}</Text>
      ) : (
        <>
          <Flex gap="4" wrap="wrap">
            <SnapshotSelect testId="snapshot-from" label={t('analytics.mx.from')} value={from ?? ''} onChange={setPickFrom} snapshots={sorted} />
            <SnapshotSelect testId="snapshot-to" label={t('analytics.mx.to')} value={to ?? ''} onChange={setPickTo} snapshots={sorted} />
          </Flex>
          {!valid ? (
            <Text role="alert" color="fg.muted" py="4">{t('analytics.mx.sameSnapshot')}</Text>
          ) : q.isPending ? (
            <Text role="status" color="fg.muted" py="4">{t('analytics.loading')}</Text>
          ) : q.error ? (
            <Flex align="center" gap="3" role="alert" py="4">
              <Text color="fg.default">{t('common.errorTitle')}</Text>
              <chakra.button type="button" onClick={() => void q.refetch()} px="3" py="1" borderRadius="chip" bg="accent.subtle" color="accent.fg" cursor="pointer">{t('common.retry')}</chakra.button>
            </Flex>
          ) : data && data.flows.length > 0 ? (
            <TransitionMatrix data={data} />
          ) : (
            <Text data-testid="analytics-transitions-empty" color="fg.muted" py="4">{t('analytics.mx.noFlows')}</Text>
          )}
        </>
      )}
    </AnalyticsCard>
  )
}
