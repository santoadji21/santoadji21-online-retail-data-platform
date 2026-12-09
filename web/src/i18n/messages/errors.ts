import { defineMessages } from '../core'

export const messages = defineMessages({
  id: {
    badInput: 'Filter tidak valid',
    tooHeavy: 'Permintaan terlalu berat',
    timeout: 'Waktu habis; coba lagi',
    notImplemented: 'Fitur ini belum tersedia',
    network: 'Tidak bisa menghubungi server',
    generic: 'Terjadi kesalahan',
  },
  en: {
    badInput: 'Invalid filter',
    tooHeavy: 'Request too complex',
    timeout: 'Timed out; try again',
    notImplemented: 'This feature is not available yet',
    network: 'Cannot reach the server',
    generic: 'Something went wrong',
  },
})
