import { ChakraProvider } from '@chakra-ui/react'
import { system } from '../theme'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BrowserRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFiltersStore } from '../state/filters'
import { App } from './App'

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <ChakraProvider value={system}>
      <QueryClientProvider client={client}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </QueryClientProvider>
    </ChakraProvider>,
  )
}

describe('shell', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
    window.history.replaceState(null, '', '/')
    useFiltersStore.getState().reset()
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('menampilkan navigasi Overview, Analytics, Negara, Pipeline & DQ, dan Docs di landmark nav', () => {
    mount()
    const nav = screen.getByRole('navigation', { name: 'Navigasi utama' })
    const links = Array.from(nav.querySelectorAll('a')).map((a) => a.textContent)
    expect(links).toEqual(['Overview', 'Analytics', 'Negara', 'Pipeline & DQ', 'Docs'])
  })

  it('tautan aktif memakai aria-current="page"', async () => {
    mount()
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Pipeline & DQ' })).not.toHaveAttribute('aria-current')
    await userEvent.click(screen.getByRole('link', { name: 'Pipeline & DQ' }))
    expect(screen.getByRole('link', { name: 'Pipeline & DQ' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Overview' })).not.toHaveAttribute('aria-current')
  })

  it('filter bertahan saat berpindah halaman, termasuk back/forward', async () => {
    mount()
    act(() => useFiltersStore.getState().set({ grain: 'QUARTER', countries: ['EIRE'], compareLastYear: false }))
    const expected = '?grain=QUARTER&country=EIRE&yoy=0'
    expect(window.location.search).toBe(expected)

    await userEvent.click(screen.getByRole('link', { name: 'Pipeline & DQ' }))
    expect(window.location.pathname).toBe('/pipeline')
    expect(window.location.search).toBe(expected)
    expect(useFiltersStore.getState().grain).toBe('QUARTER')
    expect(useFiltersStore.getState().countries).toEqual(['EIRE'])

    act(() => window.history.back())
    await waitFor(() => expect(window.location.pathname).toBe('/'))
    expect(window.location.search).toBe(expected)
    expect(useFiltersStore.getState().grain).toBe('QUARTER')
    expect(useFiltersStore.getState().compareLastYear).toBe(false)

    act(() => window.history.forward())
    await waitFor(() => expect(window.location.pathname).toBe('/pipeline'))
    expect(useFiltersStore.getState().grain).toBe('QUARTER')
  })

  it('tautan mengikuti perubahan filter setelah render', async () => {
    mount()
    act(() => useFiltersStore.getState().set({ grain: 'YEAR' }))
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'Pipeline & DQ' })).toHaveAttribute('href', '/pipeline?grain=YEAR'),
    )
  })
})
