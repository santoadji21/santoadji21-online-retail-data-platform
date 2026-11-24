import { geoBounds, geoCentroid, geoContains, geoNaturalEarth1 } from 'd3-geo'
import type { GeoPermissibleObjects } from 'd3-geo'
import { feature } from 'topojson-client'
import type { GeometryCollection, Topology } from 'topojson-specification'

export const MAP_W = 1000
export const MAP_H = 500
export const HEX_R = 5.6
const PAD_X = 8
const PAD_Y = 6

export interface HexCell {
  x: number
  y: number
  country: string
}
export interface HexGrid {
  cells: HexCell[]
  byCountry: Map<string, HexCell[]>
}

/** Skala log 0..1 pada nilai desimal string: log1p(revenue)/log1p(maks). 0 bila revenue <= 0 atau tak valid. */
export function heatFraction(revenue: string, max: string): number {
  const r = Number(revenue)
  const m = Number(max)
  if (!Number.isFinite(r) || !Number.isFinite(m) || r <= 0 || m <= 0) return 0
  return Math.min(1, Math.log1p(r) / Math.log1p(m))
}

/** Titik sudut heksagon pointy-top berpusat (x, y). */
export function hexPoints(x: number, y: number, r: number): string {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i + Math.PI / 6
    return `${(x + r * Math.cos(a)).toFixed(1)},${(y + r * Math.sin(a)).toFixed(1)}`
  }).join(' ')
}

const memo = new WeakMap<object, HexGrid>()

/**
 * Grid heksagon pointy-top (R=5.6) di atas proyeksi geoNaturalEarth1. Pusat sel di-invert ke lon/lat,
 * disaring dengan geoBounds lalu diuji geoContains. Negara kecil yang tidak mendapat sel diberi satu sel
 * di posisi centroid-nya (sel bebas terdekat, atau sel milik negara lain yang punya >= 2 sel), sehingga
 * tidak ada negara tanpa sel dan tidak ada negara yang kehilangan sel terakhirnya. Murni dan deterministik;
 * hasil di-memo per objek atlas.
 */
export function buildHexCells(topology: unknown): HexGrid {
  if (typeof topology !== 'object' || topology === null) throw new Error('buildHexCells: atlas harus berupa objek TopoJSON')
  const key = topology as object
  const hit = memo.get(key)
  if (hit) return hit
  const topo = topology as Topology
  const fc = feature(topo, topo.objects.countries as GeometryCollection<{ name: string }>)
  const lands = fc.features
    .filter((f) => f.properties?.name && f.properties.name !== 'Antarctica')
    .map((f) => {
      const [[w, s], [e, n]] = geoBounds(f as GeoPermissibleObjects)
      return { name: f.properties.name, f: f as GeoPermissibleObjects, w, s, e, n }
    })
  const projection = geoNaturalEarth1().fitExtent([[PAD_X, PAD_Y], [MAP_W - PAD_X, MAP_H - PAD_Y]], { type: 'Sphere' })
  const dx = Math.sqrt(3) * HEX_R
  const dy = 1.5 * HEX_R
  const pos: { x: number; y: number }[] = []
  const owner: (string | null)[] = []
  const count = new Map<string, number>()
  for (let row = 0, y = PAD_Y + HEX_R; y < MAP_H - PAD_Y; row++, y += dy) {
    for (let x = PAD_X + (row % 2 ? dx : dx / 2); x < MAP_W - PAD_X; x += dx) {
      pos.push({ x, y })
      let own: string | null = null
      const p = projection.invert?.([x, y])
      if (p) {
        const [lon, lat] = p
        for (const l of lands) {
          if (lat < l.s || lat > l.n) continue
          const inLon = l.w <= l.e ? lon >= l.w && lon <= l.e : lon >= l.w || lon <= l.e // melintasi garis bujur 180
          if (inLon && geoContains(l.f, p)) {
            own = l.name
            break
          }
        }
      }
      owner.push(own)
      if (own) count.set(own, (count.get(own) ?? 0) + 1)
    }
  }
  // Negara tanpa sel: pasang di sel terdekat dari centroid (urut nama supaya deterministik).
  const orphans = lands.filter((l) => !count.has(l.name)).sort((a, b) => (a.name < b.name ? -1 : 1))
  for (const l of orphans) {
    const c = projection(geoCentroid(l.f))
    if (!c) continue
    let best = -1
    let bestD = Infinity
    for (let i = 0; i < pos.length; i++) {
      const o = owner[i]
      if (o !== null && (count.get(o) ?? 0) < 2) continue // jangan mengambil sel terakhir negara lain
      const d = Math.hypot(pos[i].x - c[0], pos[i].y - c[1])
      if (d < bestD) {
        bestD = d
        best = i
      }
    }
    if (best < 0) continue
    const o = owner[best]
    if (o !== null) count.set(o, count.get(o)! - 1)
    owner[best] = l.name
    count.set(l.name, 1)
  }
  const cells: HexCell[] = []
  const byCountry = new Map<string, HexCell[]>()
  owner.forEach((o, i) => {
    if (o === null) return
    const cell = { x: pos[i].x, y: pos[i].y, country: o }
    cells.push(cell)
    const list = byCountry.get(o)
    if (list) list.push(cell)
    else byCountry.set(o, [cell])
  })
  const grid = { cells, byCountry }
  memo.set(key, grid)
  return grid
}
