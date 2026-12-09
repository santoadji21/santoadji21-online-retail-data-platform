// Dokumen dan hook halaman Pelanggan. Ditulis tangan (tidak mengubah hooks.ts/generated.ts); bentuknya mengikuti skema API.
import type { TypedDocumentNode } from '@graphql-typed-document-node/core'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { parse } from 'graphql'
import { graphqlClient } from './client'

export type AcquisitionGrain = 'MONTH' | 'QUARTER'

export interface AcquisitionPoint {
  periodStart: string
  country: string
  newCustomers: number
  returningCustomers: number
}
export interface CountrySegment {
  segment: string
  customers: number
  revenue: string
}
export interface CountryRetention {
  country: string
  customers: number
  repeatCustomers: number
  repeatRatePct: number
  ordersPerCustomer: number
  segments: CountrySegment[]
}
/** Filter yang dipakai newCustomers: tanggal dan negara pelanggan (negara transaksi pertama). */
export interface AcquisitionFilter {
  from?: string
  to?: string
  countries?: string[]
}

const doc = <R, V = Record<string, never>>(src: string) => parse(src) as unknown as TypedDocumentNode<R, V>

export const NewCustomersDocument = doc<{ newCustomers: AcquisitionPoint[] }, { filter?: AcquisitionFilter; grain: AcquisitionGrain }>(`
query NewCustomers($filter: SalesFilter, $grain: AcquisitionGrain) {
  newCustomers(filter: $filter, grain: $grain) {
    periodStart country newCustomers returningCustomers
  }
}`)

export const CountryRetentionDocument = doc<{ countryRetention: CountryRetention[] }>(`
query CountryRetention {
  countryRetention {
    country customers repeatCustomers repeatRatePct ordersPerCustomer
  }
}`)

export const useNewCustomersQuery = (variables: { filter?: AcquisitionFilter; grain: AcquisitionGrain }) =>
  useQuery({
    queryKey: ['NewCustomers', variables],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => graphqlClient.request({ document: NewCustomersDocument, variables, signal }),
  })

export const useCountryRetentionQuery = () =>
  useQuery({
    queryKey: ['CountryRetention'],
    queryFn: ({ signal }) => graphqlClient.request({ document: CountryRetentionDocument, signal }),
  })
