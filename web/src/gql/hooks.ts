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
  type CountrySummaryQueryVariables,
  type DataQualityQueryVariables,
  type KpisQueryVariables,
  type PipelineRunsQueryVariables,
  type SalesTrendQueryVariables,
  type TopProductsQueryVariables,
} from './generated'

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

export const useRfmSegmentsQuery = () =>
  useQuery({
    queryKey: ['RfmSegments'],
    queryFn: ({ signal }) => graphqlClient.request({ document: RfmSegmentsDocument, signal }),
  })
