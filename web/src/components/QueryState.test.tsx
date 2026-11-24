import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/helpers'
import { QueryState } from './QueryState'

afterEach(cleanup)

describe('QueryState', () => {
  it('loading', () => {
    renderWithProviders(<QueryState isLoading error={null} isEmpty={false} onRetry={() => {}}>x</QueryState>)
    expect(screen.getByRole('status')).toHaveTextContent('Memuat')
  })
  it('error: pesan Indonesia dan tombol Coba lagi memanggil onRetry', async () => {
    const retry = vi.fn()
    renderWithProviders(<QueryState isLoading={false} error={new Error('boom')} isEmpty={false} onRetry={retry}>x</QueryState>)
    expect(screen.getByRole('alert')).toHaveTextContent('Gagal memuat data')
    expect(screen.queryByText('boom')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Coba lagi' }))
    expect(retry).toHaveBeenCalledTimes(1)
  })
  it('kosong', () => {
    renderWithProviders(<QueryState isLoading={false} error={null} isEmpty onRetry={() => {}}>x</QueryState>)
    expect(screen.getByText('Tidak ada data untuk filter ini.')).toBeInTheDocument()
    expect(screen.queryByText('x')).not.toBeInTheDocument()
  })
  it('sukses merender anak', () => {
    renderWithProviders(<QueryState isLoading={false} error={null} isEmpty={false} onRetry={() => {}}>isi</QueryState>)
    expect(screen.getByText('isi')).toBeInTheDocument()
  })
})
