import { ChakraProvider } from '@chakra-ui/react'
import { system } from '../theme'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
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

  it('navbar menampilkan empat kelompok; bilah tab menampilkan tab kelompok aktif', () => {
    mount()
    const nav = screen.getByRole('navigation', { name: 'Navigasi utama' })
    expect(Array.from(nav.querySelectorAll('a')).map((a) => a.textContent)).toEqual(['Dashboard', 'Jelajahi', 'Data', 'Docs'])
    const tabs = screen.getByRole('navigation', { name: 'Sub-navigasi' })
    expect(Array.from(tabs.querySelectorAll('a')).map((a) => a.textContent)).toEqual(['Overview', 'Analytics'])
  })

  it('kelompok aktif memakai aria-current="page"; Data punya tiga tab', async () => {
    mount()
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Data' })).not.toHaveAttribute('aria-current')
    await userEvent.click(screen.getByRole('link', { name: 'Data' }))
    expect(screen.getByRole('link', { name: 'Data' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Dashboard' })).not.toHaveAttribute('aria-current')
    const tabs = screen.getByRole('navigation', { name: 'Sub-navigasi' })
    expect(Array.from(tabs.querySelectorAll('a')).map((a) => a.textContent)).toEqual(['Pipeline & DQ', 'Katalog Data', 'Kalender'])
  })

  it('tab Analytics pindah rute tanpa mengganti kelompok aktif, dan menandai dirinya', async () => {
    mount()
    const tabs = () => screen.getByRole('navigation', { name: 'Sub-navigasi' })
    expect(within(tabs()).getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page')
    await userEvent.click(within(tabs()).getByRole('link', { name: 'Analytics' }))
    expect(window.location.pathname).toBe('/analytics')
    expect(within(tabs()).getByRole('link', { name: 'Analytics' })).toHaveAttribute('aria-current', 'page')
    expect(within(tabs()).getByRole('link', { name: 'Overview' })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page')
  })

  it('Docs tidak memakai bilah tab dan tautannya tanpa filter', async () => {
    mount()
    act(() => useFiltersStore.getState().set({ grain: 'YEAR' }))
    expect(screen.getByRole('link', { name: 'Docs' })).toHaveAttribute('href', '/docs')
    await userEvent.click(screen.getByRole('link', { name: 'Docs' }))
    expect(screen.getByRole('link', { name: 'Docs' })).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByRole('navigation', { name: 'Sub-navigasi' })).not.toBeInTheDocument()
  })

  it('filter bertahan saat berpindah halaman, termasuk back/forward', async () => {
    mount()
    act(() => useFiltersStore.getState().set({ grain: 'QUARTER', countries: ['EIRE'], compareLastYear: false }))
    const expected = '?grain=QUARTER&country=EIRE&yoy=0'
    expect(window.location.search).toBe(expected)

    await userEvent.click(screen.getByRole('link', { name: 'Data' }))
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
      expect(screen.getByRole('link', { name: 'Data' })).toHaveAttribute('href', '/pipeline?grain=YEAR'),
    )
  })
})
