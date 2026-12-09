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
/** Radius penanda yang tidak boleh tertutup kartu mana pun (satuan viewBox). */
const MARKER_CLEAR = HEX_R + 3

export interface CalloutAnchor { name: string; ax: number; ay: number }
export interface CalloutPlacement extends CalloutAnchor { cx: number; cy: number; lx: number; ly: number }

type Seg = { x1: number; y1: number; x2: number; y2: number }
type Rect = { l: number; r: number; t: number; b: number }
const orient = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax))
export const segmentsCross = (p: Seg, q: Seg) =>
  orient(p.x1, p.y1, p.x2, p.y2, q.x1, q.y1) !== orient(p.x1, p.y1, p.x2, p.y2, q.x2, q.y2) &&
  orient(q.x1, q.y1, q.x2, q.y2, p.x1, p.y1) !== orient(q.x1, q.y1, q.x2, q.y2, p.x2, p.y2)

const rectOf = (cx: number, cy: number, pad = 0): Rect => ({ l: cx - CARD_W / 2 - pad, r: cx + CARD_W / 2 + pad, t: cy - CARD_H / 2 - pad, b: cy + CARD_H / 2 + pad })
const inRect = (x: number, y: number, k: Rect) => x >= k.l && x <= k.r && y >= k.t && y <= k.b
const segHitsRect = (s: Seg, k: Rect) =>
  inRect(s.x1, s.y1, k) || inRect(s.x2, s.y2, k) ||
  [[k.l, k.t, k.r, k.t], [k.r, k.t, k.r, k.b], [k.r, k.b, k.l, k.b], [k.l, k.b, k.l, k.t]].some(([x1, y1, x2, y2]) => segmentsCross(s, { x1, y1, x2, y2 }))
const rectsOverlap = (a: Rect, b: Rect) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b

/** Titik di tepi kartu yang dilewati garis dari jangkar ke pusat kartu. */
function edgePoint(ax: number, ay: number, cx: number, cy: number) {
  const dx = ax - cx, dy = ay - cy
  const k = Math.min(dx ? CARD_W / 2 / Math.abs(dx) : Infinity, dy ? CARD_H / 2 / Math.abs(dy) : Infinity)
  return { lx: cx + dx * Math.min(1, k), ly: cy + dy * Math.min(1, k) }
}

/** Hash deterministik (FNV-1a) agar sudut awal tiap negara stabil antar render. */
const hashAngle = (name: string) => {
  let h = 2166136261
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619)
  return ((h >>> 0) % 360) * (Math.PI / 180)
}

export const compatible = (p: CalloutPlacement, q: CalloutPlacement) =>
  !rectsOverlap(rectOf(p.cx, p.cy, 4), rectOf(q.cx, q.cy, 4)) &&
  !segHitsRect({ x1: p.ax, y1: p.ay, x2: p.lx, y2: p.ly }, rectOf(q.cx, q.cy)) &&
  !segHitsRect({ x1: q.ax, y1: q.ay, x2: q.lx, y2: q.ly }, rectOf(p.cx, p.cy)) &&
  !segmentsCross({ x1: p.ax, y1: p.ay, x2: p.lx, y2: p.ly }, { x1: q.ax, y1: q.ay, x2: q.lx, y2: q.ly })

/**
 * Tata letak tersebar: tiap kartu ditaruh dekat negaranya, di sudut yang dipilih dari hash nama
 * (stabil antar render, tampak acak). Untuk tiap negara dibuat kandidat yang sah sendiri (di dalam
 * bingkai, tidak menutupi penanda mana pun, garis tidak melewati penanda lain), diurutkan dari yang
 * terdekat dengan sedikit gangguan hash. Pencarian runut-balik (peringkat teratas dulu) memilih
 * kombinasi yang tidak saling menimpa/menyilang; bila tak ada, jatuh ke kandidat terdekat.
 */
export function layoutCallouts(anchors: readonly CalloutAnchor[]): CalloutPlacement[] {
  const mx = anchors.reduce((t, o) => t + o.ax, 0) / (anchors.length || 1)
  const my = anchors.reduce((t, o) => t + o.ay, 0) / (anchors.length || 1)
  const cands = anchors.map((a) => {
    // Arah dasar menjauhi pusat gugus jangkar (menjaga urutan sudut), simpangan dari hash nama.
    const base = Math.hypot(a.ax - mx, a.ay - my) < 1 ? hashAngle(a.name) : Math.atan2((a.ay - my) / 0.6, (a.ax - mx) / 1.5)
    const bias = Math.sin(hashAngle(a.name)) * 0.5
    const list: { p: CalloutPlacement; cost: number }[] = []
    for (let radius = 60; radius <= 420; radius += 12) {
      for (let k = 0; k < 25; k++) {
        const ang = base + bias + ((k - 12) * Math.PI) / 18
        const cx = a.ax + Math.cos(ang) * radius * 1.5
        const cy = a.ay + Math.sin(ang) * radius * 0.6
        if (cx < CARD_W / 2 + 4 || cx > MAP_W - CARD_W / 2 - 4 || cy < CALLOUT_Y_MIN || cy > CALLOUT_Y_MAX) continue
        if (anchors.some((o) => inRect(o.ax, o.ay, rectOf(cx, cy, MARKER_CLEAR)))) continue
        const e = edgePoint(a.ax, a.ay, cx, cy)
        const L = Math.hypot(e.lx - a.ax, e.ly - a.ay)
        if (anchors.some((o) => o.name !== a.name && Math.hypot(o.ax - e.lx, o.ay - e.ly) + Math.hypot(o.ax - a.ax, o.ay - a.ay) - L < 1.5)) continue
        list.push({ p: { ...a, cx, cy, ...e }, cost: radius + Math.abs(k - 12) * 4 + ((k * 37 + radius) % 11) * 6 })
      }
    }
    return list.sort((x, y) => x.cost - y.cost).slice(0, 300).map((c) => c.p)
  })
  // Runut-balik dengan MRV + forward checking: variabel dengan domain tersempit dipilih dulu.
  const result: (CalloutPlacement | undefined)[] = anchors.map(() => undefined)
  let nodes = 0
  const dfs = (domains: CalloutPlacement[][]): boolean => {
    let pick = -1
    for (let i = 0; i < domains.length; i++) if (!result[i] && (pick < 0 || domains[i].length < domains[pick].length)) pick = i
    if (pick < 0) return true
    for (const c of domains[pick]) {
      if (++nodes > 20000) return false
      const next = domains.map((d, i) => (i === pick || result[i] ? d : d.filter((q) => compatible(c, q))))
      if (next.some((d, i) => i !== pick && !result[i] && d.length === 0)) continue
      result[pick] = c
      if (dfs(next)) return true
      result[pick] = undefined
    }
    return false
  }
  if (dfs(cands)) return result as CalloutPlacement[]
  return anchors.map((a, i) => cands[i][0] ?? { ...a, cx: a.ax, cy: a.ay, lx: a.ax, ly: a.ay })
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
