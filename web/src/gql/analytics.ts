// Dokumen dan tipe halaman Analytics. Ditulis tangan karena skema API untuk query ini dikerjakan
// paralel dan codegen membaca skema dari berkas; jika skema sudah memuatnya, pindahkan ke src/graphql/*.graphql.
import type { TypedDocumentNode } from '@graphql-typed-document-node/core'
import { parse } from 'graphql'

export interface ForecastPoint {
  retailWeek: number
  weekStart: string
  actual: string | null
  projected: string | null
  low: string | null
  high: string | null
}
export interface YearForecast {
  year: number
  basisYear: number
  weeksObserved: number
  growthRatio: number
  sigma: number
  actualToDate: string
  projectedTotal: string
  low: string
  high: string
  points: ForecastPoint[]
}
export type BridgeKey = 'customers' | 'frequency' | 'unitsPerOrder' | 'pricePerUnit'
export interface BridgeEffect {
  key: string
  amount: string
  pct: number
}
export interface GrowthBridge {
  yearFrom: number
  yearTo: number
  throughWeek: number
  revenueFrom: string
  revenueTo: string
  effects: BridgeEffect[]
}
export interface SegmentFlow {
  from: string
  to: string
  customers: number
}
export interface SegmentTransitions {
  fromLabel: string
  toLabel: string
  segments: string[]
  flows: SegmentFlow[]
}
export interface SnapshotInfo {
  snapshotDate: string
  retailYear: number
  retailQuarter: number
}

const doc = <R, V = Record<string, never>>(src: string) => parse(src) as unknown as TypedDocumentNode<R, V>

export const YearForecastDocument = doc<{ yearForecast: YearForecast | null }>(`
query YearForecast {
  yearForecast {
    year basisYear weeksObserved growthRatio sigma actualToDate projectedTotal low high
    points { retailWeek weekStart actual projected low high }
  }
}`)

export const GrowthBridgeDocument = doc<{ growthBridge: GrowthBridge | null }>(`
query GrowthBridge {
  growthBridge {
    yearFrom yearTo throughWeek revenueFrom revenueTo
    effects { key amount pct }
  }
}`)

export const RfmSnapshotsDocument = doc<{ rfmSnapshots: SnapshotInfo[] }>(`
query RfmSnapshots {
  rfmSnapshots { snapshotDate retailYear retailQuarter }
}`)

export const SegmentTransitionsDocument = doc<{ segmentTransitions: SegmentTransitions }, { from: string; to: string }>(`
query SegmentTransitions($from: Date!, $to: Date!) {
  segmentTransitions(from: $from, to: $to) {
    fromLabel toLabel segments
    flows { from to customers }
  }
}`)

export type BasketSort = 'LIFT' | 'PAIR_ORDERS' | 'CONFIDENCE'
export interface BasketPair {
  productA: string
  nameA: string
  productB: string
  nameB: string
  pairOrders: number
  supportPct: number
  confidenceAB: number
  confidenceBA: number
  lift: number
}
export interface BasketSummary {
  appliedFrom: string
  appliedTo: string
  totalOrders: number
  pairs: BasketPair[]
}
export interface Companion {
  stockCode: string
  name: string
  pairOrders: number
  confidence: number
  lift: number
}
/** Hanya from/to; filter negara diabaikan API untuk query keranjang. */
export interface DateFilter {
  from?: string
  to?: string
}

export const BasketPairsDocument = doc<
  { basketPairs: BasketSummary },
  { filter?: DateFilter; sort: BasketSort; minPairOrders: number; limit: number }
>(`
query BasketPairs($filter: SalesFilter, $sort: BasketSort, $minPairOrders: Int, $limit: Int) {
  basketPairs(filter: $filter, sort: $sort, minPairOrders: $minPairOrders, limit: $limit) {
    appliedFrom appliedTo totalOrders
    pairs { productA nameA productB nameB pairOrders supportPct confidenceAB confidenceBA lift }
  }
}`)

export const ProductCompanionsDocument = doc<
  { productCompanions: Companion[] },
  { stockCode: string; filter?: DateFilter; limit: number }
>(`
query ProductCompanions($stockCode: String!, $filter: SalesFilter, $limit: Int) {
  productCompanions(stockCode: $stockCode, filter: $filter, limit: $limit) {
    stockCode name pairOrders confidence lift
  }
}`)
