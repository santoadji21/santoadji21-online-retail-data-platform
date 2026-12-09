import { defineMessages } from '../core'

export const messages = defineMessages({
  id: {
    loading: 'Memuat data…',
    errorTitle: 'Gagal memuat data',
    errorHint: 'Pastikan API berjalan, lalu coba lagi.',
    retry: 'Coba lagi',
    empty: 'Tidak ada data untuk filter ini.',
    notAvailable: 'Tidak tersedia',
    partial: 'Periode parsial',
    boundaryTitle: 'Terjadi kesalahan pada halaman',
    boundaryHint: 'Muat ulang bagian ini dengan menekan Coba lagi.',
    running: 'sedang berjalan',
  },
  en: {
    loading: 'Loading data…',
    errorTitle: 'Failed to load data',
    errorHint: 'Make sure the API is running, then try again.',
    retry: 'Try again',
    empty: 'No data for this filter.',
    notAvailable: 'Not available',
    partial: 'Partial period',
    boundaryTitle: 'Something went wrong on this page',
    boundaryHint: 'Reload this section by pressing Try again.',
    running: 'in progress',
  },
})
