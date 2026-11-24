// Dokumen dan tipe halaman Insight. Ditulis tangan karena skema API untuk query ini dikerjakan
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
