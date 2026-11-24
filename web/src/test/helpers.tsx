import { ChakraProvider } from '@chakra-ui/react'
import { system } from '../theme'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { vi } from 'vitest'
import { useLangStore, type Lang } from '../i18n'

/** Bersihkan bahasa tersimpan lalu set bahasa tes, supaya state tidak bocor antar tes. */
export function resetLang(lang: Lang = 'id') {
  useLangStore.persist.clearStorage()
  useLangStore.setState({ lang })
  document.documentElement.lang = lang
}

/** Render dengan bahasa tertentu (tanpa mereset ke `id`). */
export function renderWithLang(ui: ReactNode, lang: Lang) {
  return renderWithProviders(ui, lang)
}

export function renderWithProviders(ui: ReactNode, lang: Lang = 'id') {
  resetLang(lang)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  const result = render(
    <ChakraProvider value={system}>
      <QueryClientProvider client={client}>{ui}</QueryClientProvider>
    </ChakraProvider>,
  )
  return Object.assign(result, { queryClient: client })
}

type Handler = (body: { query: string; variables?: Record<string, unknown> }) => unknown

/** Mock fetch di level jaringan: hook sungguhan tetap dipakai. */
export function mockGraphql(handler: Handler) {
  const fn = vi.fn(async (_url: unknown, init?: { body?: string }) => {
    const body = JSON.parse(init?.body ?? '{}')
    const data = handler(body)
    return new Response(JSON.stringify({ data }), { status: 200, headers: { 'content-type': 'application/json' } })
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

export const KPIS = {
  revenue: '17068582.72',
  orders: 36969,
  units: 9000000,
  customers: 5942,
  avgOrderValue: null as string | null,
  dataFrom: '2009-12-01',
  dataTo: '2011-12-09',
  isPartial: true,
  yoy: { revenuePct: null, ordersPct: null, customersPct: null, avgOrderValuePct: null },
}
