import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFiltersStore } from '../state/filters'
import { renderWithProviders } from '../test/helpers'
import { PageSnapshotButton } from './PageSnapshotButton'

const downloadBlob = vi.fn()
vi.mock('../lib/export/download', () => ({ downloadBlob: (...a: unknown[]) => downloadBlob(...a) }))
const snapshotPdfBlob = vi.fn(async (..._a: unknown[]) => new Blob(['v']))
vi.mock('../lib/export/snapshotPdf', () => ({ snapshotPdfBlob: (...a: unknown[]) => snapshotPdfBlob(...a) }))

beforeEach(() => {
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
    renderWithProviders(<PageSnapshotButton dataFrom="2009-12-01" dataTo="2011-12-09" />)
    await userEvent.click(screen.getByRole('button', { name: 'Unduh halaman ini sebagai PDF' }))
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledOnce())
    expect(downloadBlob.mock.calls[0][1]).toBe('retail-halaman-produk-2009-12-01_2011-12-09.pdf')
    const [el, opts] = snapshotPdfBlob.mock.calls[0] as [HTMLElement, { title: string; lang: string; meta: { label: string }[] }]
    expect(el.tagName).toBe('MAIN')
    expect(opts.title).toBe('Produk')
    expect(opts.lang).toBe('id')
    expect(opts.meta.some((m) => m.label === 'Rentang data')).toBe(true)
  })
  it('label tombol mengikuti bahasa (en)', () => {
    renderWithProviders(<PageSnapshotButton />, 'en')
    expect(screen.getByRole('button', { name: 'Download this page as PDF' })).toBeInTheDocument()
  })
  it('galat saat menangkap: tampilkan pesan dan tidak mengunduh', async () => {
    snapshotPdfBlob.mockRejectedValueOnce(new Error('boom'))
    renderWithProviders(<PageSnapshotButton />)
    await userEvent.click(screen.getByRole('button', { name: 'Unduh halaman ini sebagai PDF' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ekspor gagal')
    expect(downloadBlob).not.toHaveBeenCalled()
  })
})
