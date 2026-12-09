// Hook React Query ditulis tangan di atas dokumen bertipe hasil codegen
// (plugin typescript-react-query belum kompatibel dengan graphql-request v7; lihat codegen.ts).
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { Grain } from '../lib/url'
import { graphqlClient } from './client'
import {
  CountrySummaryDocument,
  DataQualityDocument,
  KpisDocument,
  PipelineRunsDocument,
  RfmSegmentsDocument,
  SalesTrendDocument,
  TopProductsDocument,
  ProductsPageDocument,
  type CountrySummaryQueryVariables,
  type DataQualityQueryVariables,
  type KpisQueryVariables,
  type PipelineRunsQueryVariables,
  type SalesTrendQueryVariables,
  type TopProductsQueryVariables,
  type ProductsPageQueryVariables,
} from './generated'
import { BasketPairsDocument, GrowthBridgeDocument, ProductCompanionsDocument, RfmSnapshotsDocument, SegmentTransitionsDocument, YearForecastDocument, type BasketSort, type DateFilter } from './analytics'

export const useKpisQuery = (variables: KpisQueryVariables = {}) =>
  useQuery({
    queryKey: ['Kpis', variables],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => graphqlClient.request({ document: KpisDocument, variables, signal }),
  })

/**
 * Hasil membawa `request` (grain dan compareLastYear dari permintaan yang menghasilkannya),
 * supaya label/tabel/tooltip tidak memakai nilai store yang bisa lebih baru dari data
 * (placeholderData menahan data lama selama permintaan baru berjalan).
 */
export const useSalesTrendQuery = (variables: Omit<SalesTrendQueryVariables, 'grain'> & { grain: Grain }) =>
  useQuery({
    queryKey: ['SalesTrend', variables],
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const data = await graphqlClient.request({ document: SalesTrendDocument, variables, signal })
      return { ...data, request: { grain: variables.grain, compareLastYear: variables.compareLastYear ?? false } }
    },
  })

export const usePipelineRunsQuery = (variables: PipelineRunsQueryVariables = {}) =>
  useQuery({
    queryKey: ['PipelineRuns', variables],
    queryFn: ({ signal }) => graphqlClient.request({ document: PipelineRunsDocument, variables, signal }),
  })

export const useDataQualityQuery = (variables: DataQualityQueryVariables = {}) =>
  useQuery({
    queryKey: ['DataQuality', variables],
    queryFn: ({ signal }) => graphqlClient.request({ document: DataQualityDocument, variables, signal }),
  })

export const useCountrySummaryQuery = (variables: CountrySummaryQueryVariables = {}) =>
  useQuery({
    queryKey: ['CountrySummary', variables],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => graphqlClient.request({ document: CountrySummaryDocument, variables, signal }),
  })

export const useTopProductsQuery = (variables: TopProductsQueryVariables = {}) =>
  useQuery({
    queryKey: ['TopProducts', variables],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => graphqlClient.request({ document: TopProductsDocument, variables, signal }),
  })

export const useProductsPageQuery = (variables: ProductsPageQueryVariables = {}) =>
  useQuery({
    queryKey: ['ProductsPage', variables],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => graphqlClient.request({ document: ProductsPageDocument, variables, signal }),
  })

export const useRfmSegmentsQuery = () =>
  useQuery({
    queryKey: ['RfmSegments'],
    queryFn: ({ signal }) => graphqlClient.request({ document: RfmSegmentsDocument, signal }),
  })

export const useYearForecastQuery = () =>
  useQuery({
    queryKey: ['YearForecast'],
    queryFn: ({ signal }) => graphqlClient.request({ document: YearForecastDocument, signal }),
  })

export const useGrowthBridgeQuery = () =>
  useQuery({
    queryKey: ['GrowthBridge'],
    queryFn: ({ signal }) => graphqlClient.request({ document: GrowthBridgeDocument, signal }),
  })

export const useRfmSnapshotsQuery = () =>
  useQuery({
    queryKey: ['RfmSnapshots'],
    queryFn: ({ signal }) => graphqlClient.request({ document: RfmSnapshotsDocument, signal }),
  })

/** Dijalankan hanya bila kedua tanggal potret sudah dipilih. */
export const useSegmentTransitionsQuery = (from: string | null, to: string | null) =>
  useQuery({
    queryKey: ['SegmentTransitions', from, to],
    enabled: Boolean(from && to),
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => graphqlClient.request({ document: SegmentTransitionsDocument, variables: { from: from!, to: to! }, signal }),
  })

/** Garis tahun basis: lastYearRevenue per minggu retail dari salesTrend yang sudah ada; opsional, galat diabaikan UI. */
export const useForecastBasisQuery = (from: string | null, to: string | null) =>
  useQuery({
    queryKey: ['ForecastBasis', from, to],
    enabled: Boolean(from && to),
    queryFn: ({ signal }) =>
      graphqlClient.request({ document: SalesTrendDocument, variables: { filter: { from: from!, to: to! }, grain: 'WEEK_RETAIL', compareLastYear: true }, signal }),
  })

export const useBasketPairsQuery = (variables: { filter?: DateFilter; sort: BasketSort; minPairOrders: number; limit: number }) =>
  useQuery({
    queryKey: ['BasketPairs', variables],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => graphqlClient.request({ document: BasketPairsDocument, variables, signal }),
  })

export const useProductCompanionsQuery = (variables: { stockCode: string; filter?: DateFilter; limit: number }, enabled = true) =>
  useQuery({
    queryKey: ['ProductCompanions', variables],
    enabled,
    queryFn: ({ signal }) => graphqlClient.request({ document: ProductCompanionsDocument, variables, signal }),
  })
