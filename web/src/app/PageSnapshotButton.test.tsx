import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFiltersStore } from '../state/filters'
import { mockGraphql, renderWithProviders } from '../test/helpers'
import { PageSnapshotButton } from './PageSnapshotButton'

const downloadBlob = vi.fn()
vi.mock('../lib/export/download', () => ({ downloadBlob: (...a: unknown[]) => downloadBlob(...a) }))
const snapshotPdfBlob = vi.fn(async (..._a: unknown[]) => new Blob(['v']))
vi.mock('../lib/export/snapshotPdf', () => ({ snapshotPdfBlob: (...a: unknown[]) => snapshotPdfBlob(...a) }))

const KPIS = { revenue: '1.00', orders: 1, units: 1, customers: 1, avgOrderValue: null, dataFrom: '2009-12-01', dataTo: '2011-12-09', isPartial: true, yoy: { revenuePct: null, ordersPct: null, customersPct: null, avgOrderValuePct: null } }

beforeEach(() => {
  mockGraphql(() => ({ kpis: KPIS }))
  document.body.insertAdjacentHTML('beforeend', '<main id="m"><h1>Produk</h1></main>')
})
afterEach(() => {
  cleanup()
  document.getElementById('m')?.remove()
  downloadBlob.mockClear()
  snapshotPdfBlob.mockClear()
  useFiltersStore.getState().reset()
})

describe('PageSnapshotButton', () => {
  it('menangkap <main>, memakai judul h1, dan mengunduh PDF bernama retail-halaman-<judul>', async () => {
    renderWithProviders(<PageSnapshotButton />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download halaman ini sebagai PDF' })).toBeEnabled())
    await new Promise((r) => setTimeout(r, 50))
    await userEvent.click(screen.getByRole('button', { name: 'Download halaman ini sebagai PDF' }))
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledOnce())
    expect(downloadBlob.mock.calls[0][1]).toBe('retail-halaman-produk-2009-12-01_2011-12-09.pdf')
    const [el, opts] = snapshotPdfBlob.mock.calls[0] as [HTMLElement, { title: string; lang: string; meta: { label: string }[] }]
    expect(el.tagName).toBe('MAIN')
    expect(opts.title).toBe('Produk')
    expect(opts.lang).toBe('id')
    expect(opts.meta.some((m) => m.label === 'Rentang data')).toBe(true)
  })
  it('tombol berteks dan berikon, mengikuti bahasa (en)', () => {
    renderWithProviders(<PageSnapshotButton />, 'en')
    const b = screen.getByRole('button', { name: 'Download this page as PDF' })
    expect(b).toHaveTextContent('Download PDF')
    expect(b.querySelector('svg')).not.toBeNull()
  })
  it('galat saat menangkap: tampilkan pesan dan tidak mengunduh', async () => {
    snapshotPdfBlob.mockRejectedValueOnce(new Error('boom'))
    renderWithProviders(<PageSnapshotButton />)
    await userEvent.click(screen.getByRole('button', { name: 'Download halaman ini sebagai PDF' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Export gagal')
    expect(downloadBlob).not.toHaveBeenCalled()
  })
})
