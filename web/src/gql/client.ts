import { GraphQLClient } from 'graphql-request'

const DEFAULT_API_URL = 'http://127.0.0.1:28090/query'

/**
 * URL API absolut. VITE_API_URL boleh relatif (mis. `/query` untuk `make web-tunnel`, satu origin dengan dashboard),
 * tetapi graphql-request 7 memanggil `new URL(url)` tanpa basis dan melempar sebelum request dikirim; jadi path relatif
 * diselesaikan terhadap origin halaman.
 */
export function resolveApiUrl(configured: string | undefined, origin: string | undefined): string {
  const url = configured || DEFAULT_API_URL
  if (/^https?:\/\//i.test(url) || !origin) return url
  return new URL(url, origin).toString()
}

export const API_URL: string = resolveApiUrl(
  import.meta.env.VITE_API_URL,
  typeof window === 'undefined' ? undefined : window.location.origin,
)

export const graphqlClient = new GraphQLClient(API_URL)
