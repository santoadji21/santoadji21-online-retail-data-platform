import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithLang, renderWithProviders } from '../test/helpers'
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

describe('QueryState: pemetaan galat API', () => {
  const gql = (code: string) => ({ response: { errors: [{ message: 'first harus 1..50', extensions: { code } }] } })
  it.each([
    ['id', 'BAD_USER_INPUT', 'Filter tidak valid'],
    ['en', 'BAD_USER_INPUT', 'Invalid filter'],
    ['id', 'COMPLEXITY_LIMIT_EXCEEDED', 'Permintaan terlalu berat'],
    ['en', 'COMPLEXITY_LIMIT_EXCEEDED', 'Request too complex'],
    ['id', 'TIMEOUT', 'Waktu habis; coba lagi'],
    ['en', 'TIMEOUT', 'Timed out; try again'],
    ['id', 'NOT_IMPLEMENTED', 'Fitur ini belum tersedia'],
    ['en', 'NOT_IMPLEMENTED', 'This feature is not available yet'],
    ['id', 'WHATEVER', 'Terjadi kesalahan'],
    ['en', 'WHATEVER', 'Something went wrong'],
  ] as const)('%s %s', (lang, code, text) => {
    renderWithLang(<QueryState isLoading={false} error={gql(code)} isEmpty={false} onRetry={() => {}}>x</QueryState>, lang)
    expect(screen.getByRole('alert')).toHaveTextContent(text)
    expect(document.body).not.toHaveTextContent('first harus')
  })
  it.each([
    ['id', 'INTERNAL', 'Terjadi kesalahan', 'Pastikan API berjalan'],
    ['en', 'INTERNAL', 'Something went wrong', 'Make sure the API is running'],
    ['en', 'DEPTH_LIMIT_EXCEEDED', 'Something went wrong', 'Make sure the API is running'],
    ['en', 'REQUEST_TOO_LARGE', 'Something went wrong', 'Make sure the API is running'],
  ] as const)('galat server %s %s: pesan generik tanpa petunjuk API tidak berjalan', (lang, code, text, hint) => {
    renderWithLang(<QueryState isLoading={false} error={gql(code)} isEmpty={false} onRetry={() => {}}>x</QueryState>, lang)
    expect(screen.getByRole('alert')).toHaveTextContent(text)
    expect(screen.getByRole('alert')).not.toHaveTextContent(hint)
  })
  it.each([
    ['id', 'Tidak bisa menghubungi server', 'Pastikan API berjalan'],
    ['en', 'Cannot reach the server', 'Make sure the API is running'],
  ] as const)('jaringan gagal %s: petunjuk API tetap ada', (lang, text, hint) => {
    renderWithLang(<QueryState isLoading={false} error={new TypeError('Failed to fetch')} isEmpty={false} onRetry={() => {}}>x</QueryState>, lang)
    expect(screen.getByRole('alert')).toHaveTextContent(text)
    expect(screen.getByRole('alert')).toHaveTextContent(hint)
  })
  it('TypeError dari kode klien: generik tanpa petunjuk', () => {
    renderWithLang(<QueryState isLoading={false} error={new TypeError('x is undefined')} isEmpty={false} onRetry={() => {}}>x</QueryState>, 'en')
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong')
    expect(screen.getByRole('alert')).not.toHaveTextContent('Make sure the API')
  })
  it('jaringan gagal', () => {
    renderWithLang(<QueryState isLoading={false} error={new TypeError('Failed to fetch')} isEmpty={false} onRetry={() => {}}>x</QueryState>, 'en')
    expect(screen.getByRole('alert')).toHaveTextContent('Cannot reach the server')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})
