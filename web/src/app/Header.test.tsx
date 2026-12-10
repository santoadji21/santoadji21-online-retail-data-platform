import { act, cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useColorModeStore } from '../state/colorMode'
import { useFiltersStore } from '../state/filters'
import { mockGraphql, renderWithProviders } from '../test/helpers'
import { Header } from './Header'

const row = (status: string, task = 'notify_run') => ({ runId: 'r1', task, status, startedAt: '2026-11-23T14:10:28Z', finishedAt: null, raw: null, processed: null, rejected: null })

const mount = (props: Parameters<typeof Header>[0] = {}) =>
  renderWithProviders(
    <MemoryRouter>
      <Header {...props} />
    </MemoryRouter>,
  )

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  useFiltersStore.getState().reset()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Header', () => {
  it('tombol mode gelap: aria-pressed mengikuti mode, klik menyalakan kelas dark dan label ikut bahasa', async () => {
    useColorModeStore.setState({ mode: 'light' })
    mount()
    const btn = screen.getByRole('button', { name: 'Mode gelap' })
    expect(btn).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(btn)
    expect(btn).toHaveAttribute('aria-pressed', 'true')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    await userEvent.click(btn)
    expect(btn).toHaveAttribute('aria-pressed', 'false')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    await userEvent.click(screen.getByRole('button', { name: 'EN – English' }))
    expect(screen.getByRole('button', { name: 'Dark mode' })).toBeInTheDocument()
  })
  it('memuat logo, nama, dan tautan navigasi yang membawa query string filter', () => {
    mockGraphql(() => ({ pipelineRuns: [] }))
    mount()
    expect(screen.getByText('Online Retail II')).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Navigasi utama' })
    expect(Array.from(nav.querySelectorAll('a')).map((a) => a.textContent)).toEqual(['Dashboard', 'Jelajahi', 'Data', 'Docs'])
    act(() => useFiltersStore.getState().set({ grain: 'QUARTER', countries: ['EIRE'] }))
    // Kelompok menaut ke tab pertamanya; Docs tidak memakai filter.
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/?grain=QUARTER&country=EIRE')
    expect(screen.getByRole('link', { name: 'Jelajahi' })).toHaveAttribute('href', '/products?grain=QUARTER&country=EIRE')
    expect(screen.getByRole('link', { name: 'Data' })).toHaveAttribute('href', '/pipeline?grain=QUARTER&country=EIRE')
    expect(screen.getByRole('link', { name: 'Docs' })).toHaveAttribute('href', '/docs')
  })

  it('menampilkan rentang data dan badge parsial dari props; tanpa props tidak mengarang angka', () => {
    mockGraphql(() => ({ pipelineRuns: [] }))
    mount({ dataFrom: '2009-12-01', dataTo: '2011-12-09', isPartial: true })
    expect(screen.getByText('Data 2009-12-01 → 2011-12-09')).toBeInTheDocument()
    expect(screen.getByText('Periode parsial')).toBeInTheDocument()
    cleanup()
    mount()
    expect(screen.queryByText(/^Data /)).not.toBeInTheDocument()
    expect(screen.queryByText('Periode parsial')).not.toBeInTheDocument()
  })

  it.each([
    ['SUCCESS', 'Pipeline sehat'],
    ['FAILED', 'Pipeline bermasalah'],
    ['RUNNING', 'Pipeline berjalan'],
  ])('status %s menampilkan "%s"', async (status, text) => {
    const f = mockGraphql(() => ({ pipelineRuns: [row(status)] }))
    mount()
    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(JSON.parse((f.mock.calls[0] as unknown as [unknown, { body: string }])[1].body).variables).toEqual({ last: 100 })
  })

  it('run FAILED di task hulu tetap bermasalah walau task notify_run terakhir SUCCESS', async () => {
    mockGraphql(() => ({ pipelineRuns: [row('SUCCESS', 'notify_run'), row('FAILED', 'build_silver')] }))
    mount()
    expect(await screen.findByText('Pipeline bermasalah')).toBeInTheDocument()
  })

  it('ada task RUNNING menampilkan Pipeline berjalan walau baris terbaru SUCCESS', async () => {
    mockGraphql(() => ({ pipelineRuns: [row('SUCCESS', 'notify_run'), row('RUNNING', 'load')] }))
    mount()
    expect(await screen.findByText('Pipeline berjalan')).toBeInTheDocument()
  })

  it('selama memuat menampilkan keadaan netral, bukan tidak tersedia', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    mount()
    expect(screen.getByText('Memeriksa status pipeline…')).toBeInTheDocument()
    expect(screen.queryByText('Status pipeline tidak tersedia')).not.toBeInTheDocument()
  })

  it('tanpa run sama sekali menampilkan tidak tersedia', async () => {
    mockGraphql(() => ({ pipelineRuns: [] }))
    mount()
    expect(await screen.findByText('Status pipeline tidak tersedia')).toBeInTheDocument()
  })

  it('gagal dimuat menampilkan status tidak tersedia', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
    mount()
    expect(await screen.findByText('Status pipeline tidak tersedia')).toBeInTheDocument()
  })

  it('toggle bahasa: teks, document lang, localStorage, dan aria-pressed berubah', async () => {
    mockGraphql(() => ({ pipelineRuns: [row('SUCCESS')] }))
    mount({ dataFrom: '2009-12-01', dataTo: '2011-12-09', isPartial: true })
    const group = screen.getByRole('group', { name: 'Bahasa' })
    expect(group).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ID – Bahasa Indonesia' })).toHaveAttribute('aria-pressed', 'true')
    expect(await screen.findByText('Pipeline sehat')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'EN – English' }))
    expect(screen.getByRole('button', { name: 'EN – English' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Pipeline healthy')).toBeInTheDocument()
    expect(screen.getByText('Partial period')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Language' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('en')
    expect(JSON.parse(window.localStorage.getItem('retail-bi-lang')!).state.lang).toBe('en')
    await userEvent.click(screen.getByRole('button', { name: 'ID – Bahasa Indonesia' }))
    expect(screen.getByText('Periode parsial')).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('id')
  })

  it('toggle bisa dioperasikan dengan keyboard', async () => {
    mockGraphql(() => ({ pipelineRuns: [] }))
    mount()
    screen.getByRole('button', { name: 'EN – English' }).focus()
    await userEvent.keyboard('{Enter}')
    expect(document.documentElement.lang).toBe('en')
  })

  it('nama aksesibel tombol bahasa memuat teks yang tampak (WCAG 2.5.3)', () => {
    mockGraphql(() => ({ pipelineRuns: [] }))
    mount()
    for (const [visible, name] of [['ID', 'ID – Bahasa Indonesia'], ['EN', 'EN – English']]) {
      const b = screen.getByRole('button', { name })
      expect(b).toHaveTextContent(visible)
      expect(name.startsWith(visible)).toBe(true)
    }
  })

  it('live region status: tidak mengumumkan pemuatan awal maupun pergantian bahasa, hanya perubahan status', async () => {
    let status = 'SUCCESS'
    mockGraphql(() => ({ pipelineRuns: [row(status)] }))
    const { queryClient } = mount()
    expect(await screen.findByText('Pipeline sehat')).toBeInTheDocument()
    const live = screen.getByRole('status')
    expect(live).toHaveTextContent('')
    await userEvent.click(screen.getByRole('button', { name: 'EN – English' }))
    expect(screen.getByText('Pipeline healthy')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('')
    status = 'FAILED'
    await act(async () => {
      await queryClient.invalidateQueries()
    })
    await vi.waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Pipeline failing'))
    await userEvent.click(screen.getByRole('button', { name: 'ID – Bahasa Indonesia' }))
    expect(screen.getByRole('status')).toHaveTextContent('Pipeline failing') // tidak ditulis ulang saat bahasa berganti
  })
})
