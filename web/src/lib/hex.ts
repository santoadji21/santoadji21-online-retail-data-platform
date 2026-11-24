import { geoBounds, geoContains, geoNaturalEarth1 } from 'd3-geo'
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
 * disaring dengan geoBounds lalu diuji geoContains. Murni dan deterministik; hasil di-memo per objek atlas.
 */
export function buildHexCells(topology: unknown): HexGrid {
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
  const cells: HexCell[] = []
  for (let row = 0, y = PAD_Y + HEX_R; y < MAP_H - PAD_Y; row++, y += dy) {
    for (let x = PAD_X + (row % 2 ? dx : dx / 2); x < MAP_W - PAD_X; x += dx) {
      const p = projection.invert?.([x, y])
      if (!p) continue
      const [lon, lat] = p
      for (const l of lands) {
        if (lat < l.s || lat > l.n) continue
        const inLon = l.w <= l.e ? lon >= l.w && lon <= l.e : lon >= l.w || lon <= l.e // melintasi garis bujur 180
        if (inLon && geoContains(l.f, p)) {
          cells.push({ x, y, country: l.name })
          break
        }
      }
    }
  }
  const byCountry = new Map<string, HexCell[]>()
  for (const c of cells) (byCountry.get(c.country) ?? byCountry.set(c.country, []).get(c.country)!).push(c)
  const grid = { cells, byCountry }
  memo.set(key, grid)
  return grid
}
