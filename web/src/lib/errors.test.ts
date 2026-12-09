import { describe, expect, it } from 'vitest'
import { t } from '../i18n'
import { errorMessageKey } from './errors'

const gql = (code?: string) => ({ response: { errors: [{ message: 'first harus 1..50', extensions: code ? { code } : undefined }] } })

describe('errorMessageKey', () => {
  it.each([
    ['BAD_USER_INPUT', 'errors.badInput', 'Filter tidak valid', 'Invalid filter'],
    ['COMPLEXITY_LIMIT_EXCEEDED', 'errors.tooHeavy', 'Permintaan terlalu berat', 'Request too complex'],
    ['TIMEOUT', 'errors.timeout', 'Waktu habis; coba lagi', 'Timed out; try again'],
    ['NOT_IMPLEMENTED', 'errors.notImplemented', 'Fitur ini belum tersedia', 'This feature is not available yet'],
    ['INTERNAL', 'errors.generic', 'Terjadi kesalahan', 'Something went wrong'],
  ])('%s', (code, key, id, en) => {
    expect(errorMessageKey(gql(code))).toBe(key)
    expect(t('id', key as never)).toBe(id)
    expect(t('en', key as never)).toBe(en)
  })
  it('jaringan gagal (TypeError tanpa respons)', () => {
    const k = errorMessageKey(new TypeError('Failed to fetch'))
    expect(k).toBe('errors.network')
    expect(t('id', k)).toBe('Tidak bisa menghubungi server')
    expect(t('en', k)).toBe('Cannot reach the server')
  })
  it('TypeError dari kode klien (bukan fetch) bukan jaringan', () => {
    expect(errorMessageKey(new TypeError("Cannot read properties of undefined (reading 'x')"))).toBe('errors.generic')
    expect(errorMessageKey(new TypeError('NetworkError when attempting to fetch resource.'))).toBe('errors.network')
    expect(errorMessageKey(new TypeError('Load failed'))).toBe('errors.network')
    expect(errorMessageKey(new TypeError('Network request failed'))).toBe('errors.network')
  })
  it('TypeError klien yang menyebut refetch/fetch/network di tengah pesan bukan jaringan', () => {
    expect(errorMessageKey(new TypeError("Cannot read properties of undefined (reading 'refetch')"))).toBe('errors.generic')
    expect(errorMessageKey(new TypeError('refetch is not a function'))).toBe('errors.generic')
    expect(errorMessageKey(new TypeError('networkState is undefined'))).toBe('errors.generic')
  })
  it('lainnya: generik', () => {
    expect(errorMessageKey(new Error('boom'))).toBe('errors.generic')
    expect(errorMessageKey(gql())).toBe('errors.generic')
    expect(errorMessageKey(null)).toBe('errors.generic')
  })
})
