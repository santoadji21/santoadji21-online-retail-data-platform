import { act, cleanup, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFiltersStore } from '../state/filters'
import { mockGraphql, renderWithProviders } from '../test/helpers'
import { Header } from './Header'

const row = (status: string) => ({ runId: 'r1', task: 'notify', status, startedAt: '2026-11-23T14:10:28Z', finishedAt: null, raw: null, processed: null, rejected: null })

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
  it('memuat logo, nama, dan tautan navigasi yang membawa query string filter', () => {
    mockGraphql(() => ({ pipelineRuns: [] }))
    mount()
    expect(screen.getByText('Retail BI')).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Navigasi utama' })
    expect(Array.from(nav.querySelectorAll('a')).map((a) => a.textContent)).toEqual(['Overview', 'Pipeline & DQ'])
    act(() => useFiltersStore.getState().set({ grain: 'QUARTER', countries: ['EIRE'] }))
    expect(screen.getByRole('link', { name: 'Pipeline & DQ' })).toHaveAttribute('href', '/pipeline?grain=QUARTER&country=EIRE')
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute('href', '/?grain=QUARTER&country=EIRE')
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
    expect(JSON.parse((f.mock.calls[0] as unknown as [unknown, { body: string }])[1].body).variables).toEqual({ last: 1 })
  })

  it('gagal dimuat menampilkan status tidak tersedia', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
    mount()
    expect(await screen.findByText('Status pipeline tidak tersedia')).toBeInTheDocument()
  })
})
