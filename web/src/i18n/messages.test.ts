import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LANG_STORAGE_KEY, t, useLangStore, useT, type MessageKey } from '.'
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

describe('persistensi bahasa (zustand persist)', () => {
  const rehydrate = () => useLangStore.persist.rehydrate()
  beforeEach(() => {
    window.history.replaceState(null, '', '/')
    useLangStore.persist.clearStorage()
    window.localStorage.clear()
    useLangStore.setState({ lang: 'id' })
  })
  afterEach(() => vi.restoreAllMocks())

  it('default id tanpa nilai tersimpan', async () => {
    await rehydrate()
    expect(useLangStore.getState().lang).toBe('id')
  })
  it('nilai tersimpan dipulihkan dan document lang ikut', async () => {
    window.localStorage.setItem(LANG_STORAGE_KEY, JSON.stringify({ state: { lang: 'en' }, version: 1 }))
    await rehydrate()
    expect(useLangStore.getState().lang).toBe('en')
    expect(document.documentElement.lang).toBe('en')
  })
  it('nilai tersimpan tidak valid menjadi id', async () => {
    window.localStorage.setItem(LANG_STORAGE_KEY, JSON.stringify({ state: { lang: 'fr' }, version: 1 }))
    await rehydrate()
    expect(useLangStore.getState().lang).toBe('id')
    window.localStorage.setItem(LANG_STORAGE_KEY, 'bukan json')
    await rehydrate()
    expect(useLangStore.getState().lang).toBe('id')
  })
  it('setLang menulis ke localStorage di kunci retail-bi-lang, hanya { lang }', () => {
    useLangStore.getState().setLang('en')
    expect(JSON.parse(window.localStorage.getItem(LANG_STORAGE_KEY)!).state).toEqual({ lang: 'en' })
  })
  it('localStorage yang melempar: default id, pergantian tetap jalan di memori', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    await rehydrate()
    expect(useLangStore.getState().lang).toBe('id')
    useLangStore.getState().setLang('en')
    expect(useLangStore.getState().lang).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    await rehydrate()
    expect(useLangStore.getState().lang).toBe('en') // dari cadangan memori
  })
  it('?lang= tidak berpengaruh', async () => {
    window.history.replaceState(null, '', '/?lang=en')
    await rehydrate()
    expect(useLangStore.getState().lang).toBe('id')
    useLangStore.getState().setLang('en')
    expect(window.location.search).toBe('?lang=en') // URL tidak disentuh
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
    expect(JSON.parse(window.localStorage.getItem(LANG_STORAGE_KEY)!).state.lang).toBe('en')
  })
})
