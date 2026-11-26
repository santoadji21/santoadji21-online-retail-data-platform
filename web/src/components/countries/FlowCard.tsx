import { Box, Flex, Text } from '@chakra-ui/react'
import { useMemo, useState } from 'react'
import { useCountrySummaryQuery } from '../../gql/hooks'
import { useLocale, useT } from '../../i18n'
import { buildFlow, OTHERS, type FlowGroup } from '../../lib/countryFlow'
import type { CountryRow } from '../../lib/countryInsights'
import { formatCompactDecimal } from '../../lib/format'
import { colorVar } from '../../lib/tokenVar'
import { AnalyticsCard } from '../analytics/AnalyticsCard'
import { Segmented } from '../analytics/Segmented'
import { continentKey } from './continent'

/** Tahun retail dari dim_retail_calendar; API memotong ke batas data, jadi 2009 dan 2011 parsial. */
export const FLOW_PERIODS = [
  { id: '2009', year: 2009, from: '2009-02-01', to: '2010-01-30', partial: true },
  { id: '2010', year: 2010, from: '2010-01-31', to: '2011-01-29', partial: false },
  { id: '2011', year: 2011, from: '2011-01-30', to: '2012-01-28', partial: true },
] as const

const W = 900
const H = 330
const CW = 150
const BASE = 280
const MAXH = 215
const GAP = 3
const xs = [0, (W - CW) / 2, W - CW]

/** Palet bagan aliran: dominan biru (negara terbesar), lalu ungu, kuning, merah; "Lainnya" abu-abu. Semua token tema. */
export const FLOW_TOKENS = ['accent.solid', 'forecast.line', 'rfm.attention', 'delta.down.fg'] as const
const OTHERS_TOKEN = 'fg.muted'

const panel = colorVar('bg.panel')
const mix = (tok: string) => `color-mix(in srgb, ${colorVar(tok)} 55%, ${panel})`

export function FlowCard() {
  const t = useT()
  const lang = useLocale()
  const q0 = useCountrySummaryQuery({ filter: { from: FLOW_PERIODS[0].from, to: FLOW_PERIODS[0].to } })
  const q1 = useCountrySummaryQuery({ filter: { from: FLOW_PERIODS[1].from, to: FLOW_PERIODS[1].to } })
  const q2 = useCountrySummaryQuery({ filter: { from: FLOW_PERIODS[2].from, to: FLOW_PERIODS[2].to } })
  const qs = [q0, q1, q2]
  const [group, setGroup] = useState<FlowGroup>('country')
  const [noUk, setNoUk] = useState(false)
  const ready = qs.every((q) => q.data)
  const flow = useMemo(
    () =>
      ready
        ? buildFlow(
            FLOW_PERIODS.map((p, i) => ({ id: p.id, label: t('countries.fl.year', { year: p.year }), partial: p.partial, rows: (qs[i].data?.countrySummary ?? []) as CountryRow[] })),
            { group, excludeUk: noUk, top: 4 },
          )
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, q0.data, q1.data, q2.data, group, noUk, lang],
  )
  const name = (key: string) => (key === OTHERS ? t('countries.fl.others') : group === 'continent' ? t(continentKey(key)) : key)
  const tokenOf = (i: number) => (flow?.keys[i] === OTHERS ? OTHERS_TOKEN : FLOW_TOKENS[i % FLOW_TOKENS.length])
  const fmt = (v: number) => formatCompactDecimal(v.toFixed(2), { prefix: '£', lang })

  const layout = useMemo(() => {
    if (!flow) return null
    const maxTotal = Math.max(1, ...flow.periods.map((p) => p.total))
    return flow.periods.map((p) => {
      let y = BASE
      return {
        p,
        segs: p.segments.map((s) => {
          const h = Math.max(s.value > 0 ? 3 : 0, (s.value / maxTotal) * MAXH)
          y -= h
          const seg = { key: s.key, value: s.value, y0: y, y1: y + h }
          y -= GAP
          return seg
        }),
      }
    })
  }, [flow])

  return (
    <AnalyticsCard
      testId="countries-flow"
      title={t('countries.fl.title')}
      sub={t('countries.fl.sub')}
      glyph="globe"
      toolbar={
        <>
          <Segmented track="subtle" testId="flow-group" label={t('countries.fl.group')} value={group} onChange={setGroup} options={[{ value: 'country', label: t('countries.fl.byCountry') }, { value: 'continent', label: t('countries.fl.byContinent') }]} />
          <Segmented track="subtle" testId="flow-uk" label={t('countries.ct.view')} value={noUk ? 'noUk' : 'all'} onChange={(v) => setNoUk(v === 'noUk')} options={[{ value: 'all', label: t('countries.ct.withUk') }, { value: 'noUk', label: t('countries.ct.excludeUk') }]} />
        </>
      }
      isLoading={qs.some((q) => q.isPending)}
      error={qs.find((q) => q.error)?.error ?? null}
      onRetry={() => qs.forEach((q) => void q.refetch())}
      isNull={false}
    >
      {flow && layout && (
        <>
          <Flex as="ul" role="list" data-testid="flow-legend" gap="5" wrap="wrap" listStyleType="none" p="0" m="0" fontSize="sm" color="fg.muted">
            {flow.keys.map((k, i) => (
              <Flex as="li" key={k} align="center" gap="2">
                <Box as="span" aria-hidden="true" w="2.5" h="2.5" borderRadius="3px" style={{ background: `linear-gradient(180deg, ${mix(tokenOf(i))}, ${colorVar(tokenOf(i))})` }} />
                {name(k)}
              </Flex>
            ))}
          </Flex>
          <Box w="100%" overflow="hidden">
            <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={t('countries.fl.aria', { group: t(group === 'country' ? 'countries.fl.byCountry' : 'countries.fl.byContinent').toLowerCase() })} style={{ display: 'block', overflow: 'visible' }}>
              <defs>
                {flow.keys.map((k, i) => (
                  <linearGradient key={k} id={`flow-g-${i}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor={mix(tokenOf(i))} />
                    <stop offset="1" stopColor={colorVar(tokenOf(i))} />
                  </linearGradient>
                ))}
              </defs>
              {[0, 1].map((c) =>
                flow.keys.map((k, r) => {
                  const a = layout[c].segs[r]
                  const b = layout[c + 1].segs[r]
                  if (a.value <= 0 && b.value <= 0) return null
                  const xa = xs[c] + CW
                  const xb = xs[c + 1]
                  const m = (xa + xb) / 2
                  return <path key={`${c}-${k}`} data-ribbon={k} d={`M${xa} ${a.y0} C${m} ${a.y0} ${m} ${b.y0} ${xb} ${b.y0} L${xb} ${b.y1} C${m} ${b.y1} ${m} ${a.y1} ${xa} ${a.y1} Z`} fill={colorVar(tokenOf(r))} fillOpacity={0.16} stroke={panel} strokeWidth={1.5} />
                }),
              )}
              {layout.map(({ p, segs }, c) => {
                const topY = Math.min(...segs.filter((s) => s.value > 0).map((s) => s.y0), BASE)
                const last = c === layout.length - 1
                return (
                  <g key={p.id} data-period={p.id}>
                    {segs.map((s, r) =>
                      s.value > 0 ? (
                        <rect key={s.key} data-seg={s.key} x={xs[c]} y={s.y0} width={CW} height={s.y1 - s.y0} rx={Math.min(8, (s.y1 - s.y0) / 2)} fill={`url(#flow-g-${r})`}>
                          <title>{t('countries.fl.seg', { name: name(s.key), value: fmt(s.value), pct: `${p.total > 0 ? ((s.value / p.total) * 100).toFixed(1) : '0.0'}%` })}</title>
                        </rect>
                      ) : null,
                    )}
                    <text x={xs[c] + CW / 2} y={topY - 14} textAnchor="middle" fontSize={18} fontWeight={600} fill={colorVar('fg.default')}>{p.label}</text>
                    {p.partial && <text x={xs[c] + CW / 2} y={topY - 32} textAnchor="middle" fontSize={12} fill={colorVar('fg.muted')}>{t('countries.fl.partial')}</text>}
                    {last && <rect x={xs[c] + CW / 2 - 52} y={BASE + 14} width={104} height={30} rx={8} fill={colorVar('fg.default')} />}
                    <text data-total={p.id} x={xs[c] + CW / 2} y={BASE + 35} textAnchor="middle" fontSize={16} fontWeight={last ? 600 : 400} fill={last ? colorVar('bg.panel') : colorVar('fg.muted')}>{fmt(p.total)}</text>
                  </g>
                )
              })}
            </svg>
          </Box>
          <Text fontSize="xs" color="fg.muted">{t('countries.fl.note', { a: t('countries.fl.year', { year: 2009 }), b: t('countries.fl.year', { year: 2011 }) })}</Text>
        </>
      )}
    </AnalyticsCard>
  )
}
