// Dokumen dan hook bagian ML halaman Pelanggan (klaster dan churn). Ditulis tangan; bentuknya mengikuti skema API.
// Kedua query bisa null: model belum pernah dilatih.
import type { TypedDocumentNode } from '@graphql-typed-document-node/core'
import { useQuery } from '@tanstack/react-query'
import { parse } from 'graphql'
import { graphqlClient } from './client'

export interface CustomerCluster {
  cluster: number
  label: string
  customers: number
  sharePct: number
  avgRecencyDays: number
  avgOrders: number
  avgRevenue: string
  revenueSharePct: number
}
export interface SilhouetteScore {
  k: number
  silhouette: number
}
export interface CustomerClusters {
  runId: string
  k: number
  silhouette: number
  asOf: string
  clusters: CustomerCluster[]
  /** [] untuk run lama yang belum menyimpan bukti. */
  silhouetteByK: SilhouetteScore[]
}
export interface ChurnBand {
  band: 'LOW' | 'MEDIUM' | 'HIGH' | string
  customers: number
  avgProbability: number
}
export interface RocPoint {
  fpr: number
  tpr: number
}
export interface ConfusionMatrix {
  truePositive: number
  falsePositive: number
  trueNegative: number
  falseNegative: number
}
export interface CalibrationBin {
  lower: number
  upper: number
  predicted: number
  actual: number
  count: number
}
export interface FeatureWeight {
  feature: string
  weight: number
}
export interface ChurnOverview {
  runId: string
  algorithm: string
  asOf: string
  horizonDays: number
  trainUntil: string
  testFrom: string
  trainRows: number
  testRows: number
  baseRate: number
  auc: number
  precision: number
  recall: number
  threshold: number
  scoredCustomers: number
  bands: ChurnBand[]
  /** Bukti kualitas model (data uji); kosong/null untuk run lama. */
  roc: RocPoint[]
  confusion: ConfusionMatrix | null
  calibration: CalibrationBin[]
  featureWeights: FeatureWeight[]
}

const doc = <R,>(src: string) => parse(src) as unknown as TypedDocumentNode<R, Record<string, never>>

export const CustomerClustersDocument = doc<{ customerClusters: CustomerClusters | null }>(`
query CustomerClusters {
  customerClusters {
    runId k silhouette asOf
    clusters { cluster label customers sharePct avgRecencyDays avgOrders avgRevenue revenueSharePct }
    silhouetteByK { k silhouette }
  }
}`)

export const ChurnOverviewDocument = doc<{ churnOverview: ChurnOverview | null }>(`
query ChurnOverview {
  churnOverview {
    runId algorithm asOf horizonDays trainUntil testFrom trainRows testRows baseRate auc precision recall threshold scoredCustomers
    bands { band customers avgProbability }
    roc { fpr tpr }
    confusion { truePositive falsePositive trueNegative falseNegative }
    calibration { lower upper predicted actual count }
    featureWeights { feature weight }
  }
}`)

export const useCustomerClustersQuery = () =>
  useQuery({
    queryKey: ['CustomerClusters'],
    queryFn: ({ signal }) => graphqlClient.request({ document: CustomerClustersDocument, signal }),
  })

export const useChurnOverviewQuery = () =>
  useQuery({
    queryKey: ['ChurnOverview'],
    queryFn: ({ signal }) => graphqlClient.request({ document: ChurnOverviewDocument, signal }),
  })
