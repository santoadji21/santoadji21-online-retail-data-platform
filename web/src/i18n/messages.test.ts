import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LANG_STORAGE_KEY, resolveInitialLang, t, useLangStore, useT, type MessageKey } from '.'
import { CATALOG, DOMAINS } from './messages'

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

describe('katalog pesan', () => {
  it('semua kunci ada di kedua bahasa dengan teks tidak kosong', () => {
    for (const [domain, m] of Object.entries(DOMAINS)) {
      const idKeys = Object.keys(m.id).sort()
      expect(Object.keys(m.en).sort(), domain).toEqual(idKeys)
      for (const k of idKeys) {
        expect((m.id as Record<string, string>)[k].trim(), `${domain}.${k} id`).not.toBe('')
        expect((m.en as Record<string, string>)[k].trim(), `${domain}.${k} en`).not.toBe('')
      }
    }
  })

  it('placeholder {param} identik antara id dan en', () => {
    for (const key of Object.keys(CATALOG.id)) {
      expect(placeholders(CATALOG.en[key]), key).toEqual(placeholders(CATALOG.id[key]))
    }
  })

  it('tidak ada kunci ganda lintas domain', () => {
    const keys = Object.keys(CATALOG.id)
    expect(new Set(keys).size).toBe(keys.length)
    const total = Object.values(DOMAINS).reduce((n, m) => n + Object.keys(m.id).length, 0)
    expect(keys.length).toBe(total)
  })
})

describe('urutan penentuan bahasa awal', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/')
    window.localStorage.clear()
  })
  afterEach(() => vi.restoreAllMocks())

  it('default id', () => expect(resolveInitialLang()).toBe('id'))
  it('localStorage dipakai bila ada', () => {
    window.localStorage.setItem(LANG_STORAGE_KEY, 'en')
    expect(resolveInitialLang()).toBe('en')
  })
  it('?lang= menang atas localStorage dan tidak ditulis balik', () => {
    window.localStorage.setItem(LANG_STORAGE_KEY, 'en')
    window.history.replaceState(null, '', '/?lang=id')
    expect(resolveInitialLang()).toBe('id')
    expect(window.localStorage.getItem(LANG_STORAGE_KEY)).toBe('en')
    expect(window.location.search).toBe('?lang=id')
  })
  it('nilai tidak valid diabaikan', () => {
    window.localStorage.setItem(LANG_STORAGE_KEY, 'fr')
    window.history.replaceState(null, '', '/?lang=xx')
    expect(resolveInitialLang()).toBe('id')
    window.localStorage.setItem(LANG_STORAGE_KEY, 'en')
    expect(resolveInitialLang()).toBe('en') // ?lang tidak valid jatuh ke localStorage
  })
  it('localStorage yang melempar tidak membuat crash', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(resolveInitialLang()).toBe('id')
  })
})

describe('t dan useT', () => {
  beforeEach(() => useLangStore.getState().setLang('id'))

  it('menerjemahkan dan mengisi placeholder', () => {
    expect(t('id', 'layout.dataRange', { from: 'A', to: 'B' })).toBe('Data A → B')
    expect(t('en', 'layout.healthy')).toBe('Healthy pipeline')
    expect(t('en', 'layout.dataRange')).toBe('Data {from} → {to}') // param kurang dibiarkan
  })

  it('kunci hilang di en jatuh ke id, lalu ke kunci; peringatan sekali per kunci', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const orig = CATALOG.en['common.retry']
    delete CATALOG.en['common.retry']
    try {
      expect(t('en', 'common.retry')).toBe('Coba lagi')
      expect(t('en', 'common.retry')).toBe('Coba lagi')
      expect(warn).toHaveBeenCalledTimes(1)
      expect(t('en', 'nope.missing' as MessageKey)).toBe('nope.missing')
    } finally {
      CATALOG.en['common.retry'] = orig
    }
  })

  it('useT berganti bahasa dan memicu render ulang', () => {
    const { result } = renderHook(() => useT()('common.retry'))
    expect(result.current).toBe('Coba lagi')
    act(() => useLangStore.getState().setLang('en'))
    expect(result.current).toBe('Try again')
    expect(document.documentElement.lang).toBe('en')
    expect(window.localStorage.getItem(LANG_STORAGE_KEY)).toBe('en')
  })
})
