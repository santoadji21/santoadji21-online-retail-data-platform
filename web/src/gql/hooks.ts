// Hook React Query ditulis tangan di atas dokumen bertipe hasil codegen
// (plugin typescript-react-query belum kompatibel dengan graphql-request v7; lihat codegen.ts).
import { useQuery } from '@tanstack/react-query'
import { graphqlClient } from './client'
import {
  DataQualityDocument,
  KpisDocument,
  PipelineRunsDocument,
  SalesTrendDocument,
  type DataQualityQueryVariables,
  type KpisQueryVariables,
  type PipelineRunsQueryVariables,
  type SalesTrendQueryVariables,
} from './generated'

export const useKpisQuery = (variables: KpisQueryVariables = {}) =>
  useQuery({
    queryKey: ['Kpis', variables],
    queryFn: () => graphqlClient.request(KpisDocument, variables),
  })

export const useSalesTrendQuery = (variables: SalesTrendQueryVariables) =>
  useQuery({
    queryKey: ['SalesTrend', variables],
    queryFn: () => graphqlClient.request(SalesTrendDocument, variables),
  })

export const usePipelineRunsQuery = (variables: PipelineRunsQueryVariables = {}) =>
  useQuery({
    queryKey: ['PipelineRuns', variables],
    queryFn: () => graphqlClient.request(PipelineRunsDocument, variables),
  })

export const useDataQualityQuery = (variables: DataQualityQueryVariables = {}) =>
  useQuery({
    queryKey: ['DataQuality', variables],
    queryFn: () => graphqlClient.request(DataQualityDocument, variables),
  })
