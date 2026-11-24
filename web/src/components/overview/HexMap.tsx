import { Box, Flex, Text } from '@chakra-ui/react'
import { useEffect, useMemo, useRef, useState } from 'react'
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
export const CALLOUTS = 8
/** Ukuran kartu callout (satuan viewBox) dan jarak minimum antar kartu dalam satu kolom. */
export const CARD_W = 150
export const CARD_H = 44
export const CARD_GAP = 8
/** Di bawah lebar ini (px) kartu callout tidak muat: tampilkan daftar peringkat di bawah peta. */
export const NARROW_PX = 900
/** Pusat horizontal kolom kartu di tepi kiri dan kanan bingkai. */
export const COL_X = { left: CARD_W / 2 + 6, right: MAP_W - CARD_W / 2 - 6 }

export interface CalloutAnchor { name: string; ax: number; ay: number }
export interface CalloutPlacement extends CalloutAnchor { side: 'left' | 'right'; cx: number; cy: number; lx: number; ly: number }

type Seg = { x1: number; y1: number; x2: number; y2: number }
const orient = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax))
export const segmentsCross = (p: Seg, q: Seg) =>
  orient(p.x1, p.y1, p.x2, p.y2, q.x1, q.y1) !== orient(p.x1, p.y1, p.x2, p.y2, q.x2, q.y2) &&
  orient(q.x1, q.y1, q.x2, q.y2, p.x1, p.y1) !== orient(q.x1, q.y1, q.x2, q.y2, p.x2, p.y2)

function permutations<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs]
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r]))
}

/**
 * Tata letak otomatis: setengah jangkar paling kiri ke kolom kiri, sisanya ke kolom kanan.
 * Dalam kolom, slot y dibuat rata (jarak minimum antar kartu) dekat y jangkar, lalu urutan
 * penempatan dipilih dari semua permutasi: tanpa garis berpotongan, dengan total jarak terpendek.
 */
export function layoutCallouts(anchors: readonly CalloutAnchor[]): CalloutPlacement[] {
  const byX = [...anchors].sort((a, b) => a.ax - b.ax)
  const half = Math.ceil(byX.length / 2)
  const out: CalloutPlacement[] = []
  for (const side of ['left', 'right'] as const) {
    const group = side === 'left' ? byX.slice(0, half) : byX.slice(half)
    if (!group.length) continue
    const step = CARD_H + CARD_GAP
    const sorted = [...group].sort((a, b) => a.ay - b.ay)
    // Slot y: dekati y jangkar terurut, dorong agar berjarak >= step, lalu geser ke dalam batas.
    const ys: number[] = []
    sorted.forEach((a, i) => ys.push(Math.max(clamp(a.ay, CALLOUT_Y_MIN, CALLOUT_Y_MAX), i ? ys[i - 1] + step : -Infinity)))
    const over = ys[ys.length - 1] - CALLOUT_Y_MAX
    if (over > 0) for (let i = 0; i < ys.length; i++) ys[i] -= over
    const cx = COL_X[side]
    const lx = side === 'left' ? cx + CARD_W / 2 : cx - CARD_W / 2
    const place = (order: CalloutAnchor[]) => order.map((a, i): CalloutPlacement => ({ ...a, side, cx, cy: ys[i], lx, ly: ys[i] }))
    let best: CalloutPlacement[] | null = null
    let bestCost = Infinity
    let bestAny: CalloutPlacement[] = place(sorted)
    let bestAnyCost = Infinity
    for (const perm of permutations(sorted)) {
      const pl = place(perm)
      const cost = pl.reduce((c, p) => c + Math.abs(p.cy - p.ay), 0)
      let crosses = false
      for (let i = 0; i < pl.length && !crosses; i++) for (let j = i + 1; j < pl.length; j++) {
        if (segmentsCross({ x1: pl[i].ax, y1: pl[i].ay, x2: pl[i].lx, y2: pl[i].ly }, { x1: pl[j].ax, y1: pl[j].ay, x2: pl[j].lx, y2: pl[j].ly })) { crosses = true; break }
      }
      if (cost < bestAnyCost) { bestAny = pl; bestAnyCost = cost }
      if (!crosses && cost < bestCost) { best = pl; bestCost = cost }
    }
    out.push(...(best ?? bestAny))
  }
  return out
}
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

  const frameRef = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(false)
  const ready = atlas.status === 'ready'
  useEffect(() => {
    const el = frameRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const w = el.getBoundingClientRect().width
      setNarrow(w > 0 && w < NARROW_PX)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ready])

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
    const ranked = [...byAtlas.entries()]
      .sort((a, b) => Number(b[1].revenue) - Number(a[1].revenue))
      .slice(0, CALLOUTS)
      .map(([name, s], i) => {
        const a = anchorOf(grid.byCountry.get(name)!)
        return { name, original: s.original, rank: i + 1, value: formatCompactDecimal(s.revenue, { prefix: '£' }), ax: a.x, ay: a.y }
      })
    const placed = new Map(layoutCallouts(ranked).map((p) => [p.name, p]))
    const top = ranked.map((r) => ({ ...r, ...placed.get(r.name)! }))
    return { countries, top }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid, rows, lang])

  if (atlas.status === 'error') return <Text color="fg.muted">{t('map.error')}</Text>
  if (!view) return <Text color="fg.muted">{t('map.loading')}</Text>

  const PAD = (MAP_FRAME_H - MAP_H) / 2
  return (
    <>
    <Box
      ref={frameRef}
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
            {!narrow && <line x1={co.ax} y1={co.ay} x2={co.lx} y2={co.ly} stroke={colorVar(T.callout)} strokeWidth={1} strokeDasharray="3 3" />}
            <circle cx={co.ax} cy={co.ay} r={HEX_R} fill={colorVar(T.marker)} stroke={colorVar(T.markerRing)} strokeWidth={1.5} />
          </g>
        ))}
      </svg>
      {!narrow && view.top.map((co) => (
        <Flex
          key={co.name}
          data-callout={co.name}
          position="absolute"
          left={`${(co.cx / MAP_W) * 100}%`}
          w={`${(CARD_W / MAP_W) * 100}%`}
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
    {narrow && (
      <Box as="ol" data-testid="map-ranking" aria-label={t('map.rankingLabel')} listStyleType="none" m="0" mt="2" p="0" display="grid" gridTemplateColumns="1fr" rowGap="1.5">
        {view.top.map((co) => (
          <Flex as="li" key={co.name} data-ranking={co.name} align="center" gap="2" minW="0" fontSize="xs">
            <Text as="span" color="fg.muted" w="3" flexShrink={0}>{co.rank}</Text>
            <Flag country={co.original} />
            <Text as="span" color="fg.muted" truncate flex="1" minW="0">{co.name}</Text>
            <Text as="span" fontWeight="semibold" flexShrink={0}>{co.value}</Text>
          </Flex>
        ))}
      </Box>
    )}
    </>
  )
}
