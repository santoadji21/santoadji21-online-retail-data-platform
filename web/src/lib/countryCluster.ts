import { type Derived } from './countryInsights'

/**
 * Klaster negara (K-Means, tanpa pustaka): fitur dibakukan (z-score) dari log10(revenue), log10(AOV) dan
 * pesanan per pelanggan. Negara "data tipis" (< MIN_CUSTOMERS pelanggan) tidak diklasterkan: rasionya bising.
 * Deterministik: inisialisasi farthest-point dari titik berurutan tetap, tanpa acak, jadi hasil sama setiap muat.
 * k dipilih 2..5 dengan silhouette tertinggi. Deskriptif/eksploratif, bukan model prediktif.
 */
export interface ClusterResult {
  k: number
  silhouette: number
  /** country -> indeks klaster (urut revenue rata-rata turun; 0 = klaster revenue tertinggi). */
  assignment: Map<string, number>
  clusters: ClusterInfo[]
  /** Negara yang tidak diklasterkan (data tipis atau fitur tidak terhitung). */
  excluded: string[]
}

export type Level = 'high' | 'mid' | 'low'
export interface ClusterInfo {
  index: number
  members: Derived[]
  revenue: number
  avgRevenue: number
  avgAov: number
  avgOrdersPerCustomer: number
  /** Posisi rata-rata fitur relatif terhadap seluruh negara terklaster (z-score ke tinggi/sedang/rendah). */
  revenueLevel: Level
  aovLevel: Level
  loyaltyLevel: Level
}

type Vec = [number, number, number]

const dist2 = (a: Vec, b: Vec) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2

function features(r: Derived): Vec | null {
  if (!(r.rev > 0) || r.aov === null || !(r.aov > 0) || r.ordersPerCustomer === null) return null
  return [Math.log10(r.rev), Math.log10(r.aov), r.ordersPerCustomer]
}

function standardize(vs: Vec[]): Vec[] {
  const n = vs.length
  const mean = [0, 1, 2].map((j) => vs.reduce((s, v) => s + v[j], 0) / n)
  const sd = [0, 1, 2].map((j) => Math.sqrt(vs.reduce((s, v) => s + (v[j] - mean[j]) ** 2, 0) / n) || 1)
  return vs.map((v) => [(v[0] - mean[0]) / sd[0], (v[1] - mean[1]) / sd[1], (v[2] - mean[2]) / sd[2]] as Vec)
}

export function kmeans(points: Vec[], k: number, iters = 100): { labels: number[]; centroids: Vec[] } {
  // Farthest-point init mulai dari titik pertama (urutan masukan tetap).
  const centroids: Vec[] = [points[0]]
  while (centroids.length < k) {
    let best = 0
    let bestD = -1
    points.forEach((p, i) => {
      const d = Math.min(...centroids.map((c) => dist2(p, c)))
      if (d > bestD) {
        bestD = d
        best = i
      }
    })
    centroids.push(points[best])
  }
  let labels = new Array<number>(points.length).fill(0)
  for (let it = 0; it < iters; it++) {
    const next = points.map((p) => {
      let b = 0
      for (let c = 1; c < k; c++) if (dist2(p, centroids[c]) < dist2(p, centroids[b])) b = c
      return b
    })
    const changed = next.some((l, i) => l !== labels[i])
    labels = next
    for (let c = 0; c < k; c++) {
      const m = points.filter((_, i) => labels[i] === c)
      if (m.length) centroids[c] = [0, 1, 2].map((j) => m.reduce((s, p) => s + p[j], 0) / m.length) as Vec
    }
    if (!changed && it > 0) break
  }
  return { labels, centroids }
}

export function silhouette(points: Vec[], labels: number[], k: number): number {
  if (points.length < 3) return 0
  let total = 0
  points.forEach((p, i) => {
    const sums = new Array<number>(k).fill(0)
    const cnt = new Array<number>(k).fill(0)
    points.forEach((q, j) => {
      if (i === j) return
      sums[labels[j]] += Math.sqrt(dist2(p, q))
      cnt[labels[j]] += 1
    })
    const own = labels[i]
    if (cnt[own] === 0) return // klaster tunggal: s = 0
    const a = sums[own] / cnt[own]
    let b = Infinity
    for (let c = 0; c < k; c++) if (c !== own && cnt[c] > 0) b = Math.min(b, sums[c] / cnt[c])
    total += Number.isFinite(b) ? (b - a) / Math.max(a, b) : 0
  })
  return total / points.length
}

const level = (z: number): Level => (z > 0.5 ? 'high' : z < -0.5 ? 'low' : 'mid')

export function clusterCountries(rows: readonly Derived[]): ClusterResult | null {
  const usable = rows.filter((r) => !r.thin).map((r) => ({ r, f: features(r) })).filter((x): x is { r: Derived; f: Vec } => x.f !== null)
  const excluded = rows.filter((r) => !usable.some((u) => u.r.country === r.country)).map((r) => r.country)
  if (usable.length < 6) return null
  const z = standardize(usable.map((u) => u.f))
  let best: { k: number; s: number; labels: number[] } | null = null
  for (let k = 2; k <= Math.min(5, Math.floor(usable.length / 2)); k++) {
    const { labels } = kmeans(z, k)
    if (new Set(labels).size < k) continue
    const s = silhouette(z, labels, k)
    if (best === null || s > best.s + 1e-9) best = { k, s, labels }
  }
  if (!best) return null
  // Urutkan klaster menurut revenue rata-rata turun: 0 = terbesar.
  const groups = Array.from({ length: best.k }, (_, c) => usable.filter((_, i) => best!.labels[i] === c).map((u) => u.r))
  const order = groups.map((g, c) => ({ c, avg: g.reduce((s, r) => s + r.rev, 0) / g.length })).sort((a, b) => b.avg - a.avg).map((x) => x.c)
  const meanOf = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length
  const allLogRev = usable.map((u) => u.f[0])
  const allLogAov = usable.map((u) => u.f[1])
  const allOpc = usable.map((u) => u.f[2])
  const sd = (xs: number[]) => Math.sqrt(meanOf(xs.map((v) => (v - meanOf(xs)) ** 2))) || 1
  const assignment = new Map<string, number>()
  const clusters = order.map((c, index) => {
    const members = groups[c]
    members.forEach((m) => assignment.set(m.country, index))
    const fm = members.map((m) => features(m) as Vec)
    return {
      index,
      members: [...members].sort((a, b) => b.rev - a.rev),
      revenue: members.reduce((s, r) => s + r.rev, 0),
      avgRevenue: meanOf(members.map((m) => m.rev)),
      avgAov: meanOf(members.map((m) => m.aov as number)),
      avgOrdersPerCustomer: meanOf(members.map((m) => m.ordersPerCustomer as number)),
      revenueLevel: level((meanOf(fm.map((v) => v[0])) - meanOf(allLogRev)) / sd(allLogRev)),
      aovLevel: level((meanOf(fm.map((v) => v[1])) - meanOf(allLogAov)) / sd(allLogAov)),
      loyaltyLevel: level((meanOf(fm.map((v) => v[2])) - meanOf(allOpc)) / sd(allOpc)),
    }
  })
  return { k: best.k, silhouette: best.s, assignment, clusters, excluded }
}
