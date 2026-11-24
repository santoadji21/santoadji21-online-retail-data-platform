import { expect, it } from 'vitest'
import type { CountrySummaryQuery, KpisQuery, RfmSegmentsQuery, TopProductsQuery } from './generated'
import type { RfmSegmentRow, RfmSummaryData } from '../components/overview/rfmTypes'
import type { CountryRow, KpisData, KpiYoyData, ProductRow } from '../components/overview/overviewTypes'

// Pemeriksaan statis (dijalankan `npm run typecheck`): tipe hasil codegen harus dapat
// ditugaskan ke interface prop lokal komponen.
type Assert<_T extends true> = never
type Ok<A, B> = [A] extends [B] ? true : false

export type _Kpis = Assert<Ok<KpisQuery['kpis'], KpisData>>
export type _Yoy = Assert<Ok<KpisQuery['kpis']['yoy'], KpiYoyData>>
export type _Country = Assert<Ok<CountrySummaryQuery['countrySummary'][number], CountryRow>>
export type _Product = Assert<Ok<TopProductsQuery['topProducts'][number], ProductRow>>
export type _Rfm = Assert<Ok<RfmSegmentsQuery['rfmSegments'], RfmSummaryData>>
export type _RfmRow = Assert<Ok<RfmSegmentsQuery['rfmSegments']['segments'][number], RfmSegmentRow>>

it('tipe codegen kompatibel dengan prop komponen (dicek saat typecheck)', () => {
  expect(true).toBe(true)
})
