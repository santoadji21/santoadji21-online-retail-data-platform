import { Box, Flex, Text } from '@chakra-ui/react'
import { useEffect, useMemo, useState } from 'react'
import { useLocale, useT } from '../../i18n'
import { atlasName } from '../../lib/atlasNames'
import { formatCompactDecimal } from '../../lib/format'
import { buildHexCells, heatFraction, hexPoints, HEX_R, MAP_H, MAP_W, type HexCell } from '../../lib/hex'
import { colorVar } from '../../lib/tokenVar'
import { Flag } from '../Flag'

export interface HexMapRow {
  country: string
  revenue: string
}

const loadWorldAtlas = () => import('world-atlas/countries-110m.json').then((m) => m.default as unknown)

/** Token warna yang dipakai peta; satu sumber untuk render dan tes tema. */
export const HEX_COLOR_TOKENS = {
  land: 'map.land',
  heatHigh: 'heat.high',
  heatLow: 'heat.low',
  callout: 'fg.muted',
  marker: 'delta.down.fg',
  markerRing: 'bg.panel',
} as const
const T = HEX_COLOR_TOKENS
const LAND = colorVar(T.land)
const mix = (fraction: number) =>
  `color-mix(in srgb, ${colorVar(T.heatHigh)} ${Math.round(fraction * 100)}%, ${colorVar(T.heatLow)})`

/** Tinggi bingkai peta (satuan viewBox): dipangkas ke 1000:440 (kutub kosong dibuang) agar kartu tidak menjulang; peta ditaruh di tengah. */
export const MAP_FRAME_H = 440
/** Batas vertikal tengah kartu callout (satuan viewBox) agar tetap di dalam bingkai terpangkas. */
export const CALLOUT_Y_MIN = (MAP_H - MAP_FRAME_H) / 2 + 22
export const CALLOUT_Y_MAX = MAP_H - (MAP_H - MAP_FRAME_H) / 2 - 22
const CALLOUTS = 4
/** Offset kartu callout dari penanda (satuan viewBox), per nama atlas. */
export const OFFSETS: Record<string, { dx: number; dy: number }> = {
  'United Kingdom': { dx: -170, dy: -35 },
  Ireland: { dx: -200, dy: 40 },
  Netherlands: { dx: 10, dy: -70 },
  Germany: { dx: 150, dy: 30 },
  France: { dx: -90, dy: 90 },
  Australia: { dx: -90, dy: -90 },
}
export const DEFAULT_OFFSET = { dx: 70, dy: -70 }
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Sel terdekat dari pusat massa semua sel negara, supaya penanda selalu jatuh di atas heksagon negaranya. */
export function anchorOf(cells: readonly HexCell[]): HexCell {
  const mx = cells.reduce((s, c) => s + c.x, 0) / cells.length
  const my = cells.reduce((s, c) => s + c.y, 0) / cells.length
  return cells.reduce((best, c) => (Math.hypot(c.x - mx, c.y - my) < Math.hypot(best.x - mx, best.y - my) ? c : best))
}

type Atlas = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: unknown }

export function HexMap({ rows, loadAtlas = loadWorldAtlas }: { rows: readonly HexMapRow[]; loadAtlas?: () => Promise<unknown> }) {
  const t = useT()
  const lang = useLocale()
  const [atlas, setAtlas] = useState<Atlas>({ status: 'loading' })
  useEffect(() => {
    let live = true
    loadAtlas().then(
      (data) => live && setAtlas({ status: 'ready', data }),
      () => live && setAtlas({ status: 'error' }),
    )
    return () => {
      live = false
    }
  }, [loadAtlas])

  const grid = useMemo(() => (atlas.status === 'ready' ? buildHexCells(atlas.data) : null), [atlas])

  const view = useMemo(() => {
    if (!grid) return null
    const byAtlas = new Map<string, { original: string; revenue: string }>()
    for (const r of rows) {
      const name = atlasName(r.country)
      if (name && grid.byCountry.has(name) && Number(r.revenue) > 0) byAtlas.set(name, { original: r.country, revenue: r.revenue })
    }
    const max = [...byAtlas.values()].reduce((m, v) => (Number(v.revenue) > Number(m) ? v.revenue : m), '0')
    const countries = [...grid.byCountry.entries()].map(([name, cells]) => {
      const sale = byAtlas.get(name)
      return {
        name,
        d: cells.map((c) => `M${hexPoints(c.x, c.y, HEX_R - 0.5).replace(/ /g, 'L')}Z`).join(''),
        fill: sale ? mix(heatFraction(sale.revenue, max)) : LAND,
        title: sale ? t('map.cellTitle', { name, value: formatCompactDecimal(sale.revenue, { prefix: '£' }) }) : name,
      }
    })
    const top = [...byAtlas.entries()]
      .sort((a, b) => Number(b[1].revenue) - Number(a[1].revenue))
      .slice(0, CALLOUTS)
      .map(([name, s]) => {
        const a = anchorOf(grid.byCountry.get(name)!)
        const o = OFFSETS[name] ?? DEFAULT_OFFSET
        return { name, original: s.original, value: formatCompactDecimal(s.revenue, { prefix: '£' }), ax: a.x, ay: a.y, cx: clamp(a.x + o.dx, 75, MAP_W - 75), cy: clamp(a.y + o.dy, CALLOUT_Y_MIN, CALLOUT_Y_MAX) }
      })
    return { countries, top }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid, rows, lang])

  if (atlas.status === 'error') return <Text color="fg.muted">{t('map.error')}</Text>
  if (!view) return <Text color="fg.muted">{t('map.loading')}</Text>

  const PAD = (MAP_FRAME_H - MAP_H) / 2
  return (
    <Box
      position="relative"
      w="100%"
      aria-label={t('map.groupLabel')}
      role="group"
      data-testid="map-frame"
      bg="bg.subtle"
      borderRadius="card"
      overflow="hidden"
      style={{ aspectRatio: `${MAP_W} / ${MAP_FRAME_H}` }}
    >
      <svg viewBox={`0 ${-PAD} ${MAP_W} ${MAP_FRAME_H}`} width="100%" height="100%" role="img" aria-label={t('map.svgLabel')} style={{ display: 'block' }}>
        {view.countries.map((c) => (
          <path key={c.name} data-country={c.name} d={c.d} fill={c.fill}>
            <title>{c.title}</title>
          </path>
        ))}
        {view.top.map((co) => (
          <g key={co.name} pointerEvents="none">
            <line x1={co.ax} y1={co.ay} x2={co.cx} y2={co.cy} stroke={colorVar(T.callout)} strokeWidth={1} strokeDasharray="3 3" />
            <circle cx={co.ax} cy={co.ay} r={HEX_R} fill={colorVar(T.marker)} stroke={colorVar(T.markerRing)} strokeWidth={1.5} />
          </g>
        ))}
      </svg>
      {view.top.map((co) => (
        <Flex
          key={co.name}
          data-callout={co.name}
          position="absolute"
          left={`${(co.cx / MAP_W) * 100}%`}
          top={`${((co.cy + PAD) / MAP_FRAME_H) * 100}%`}
          transform="translate(-50%, -50%)"
          align="center"
          gap="2"
          bg="bg.panel"
          borderRadius="chip"
          boxShadow="card"
          px="2.5"
          py="1.5"
          pointerEvents="none"
        >
          <Flag country={co.original} />
          <Box lineHeight="1.15">
            <Text fontSize="xs" color="fg.muted">{co.name}</Text>
            <Text fontSize="sm" fontWeight="semibold">{co.value}</Text>
          </Box>
        </Flex>
      ))}
      <Flex data-testid="map-legend" position="absolute" left="3" bottom="2" align="center" gap="2" fontSize="xs" color="fg.muted">
        <Text as="span">{t('map.low')}</Text>
        <Box aria-hidden="true" w="80px" h="8px" borderRadius="full" style={{ background: `linear-gradient(to right, ${colorVar(T.heatLow)}, ${colorVar(T.heatHigh)})` }} />
        <Text as="span">{t('map.high')}</Text>
      </Flex>
    </Box>
  )
}
