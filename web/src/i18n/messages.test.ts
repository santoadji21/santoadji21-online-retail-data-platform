import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LANG_STORAGE_KEY, safeStorage, t, tn, useLangStore, useT, type MessageKey } from '.'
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

describe('pesan jamak (_one/_other)', () => {
  const base = (k: string) => k.replace(/_(one|other)$/, '')
  it('setiap kunci jamak punya pasangan _one dan _other; id memakai teks sama untuk keduanya', () => {
    const plural = Object.keys(CATALOG.id).filter((k) => /_(one|other)$/.test(k))
    expect(plural.length).toBeGreaterThan(0)
    for (const k of plural) {
      expect(CATALOG.id[`${base(k)}_one`], k).toBeDefined()
      expect(CATALOG.id[`${base(k)}_other`], k).toBeDefined()
    }
    for (const k of plural.filter((x) => x.endsWith('_one'))) expect(CATALOG.id[k], k).toBe(CATALOG.id[`${base(k)}_other`])
  })
  it('en memilih bentuk lewat Intl.PluralRules: 0 dan 2 jamak, 1 tunggal', () => {
    expect(tn('en', 'overview.productsTotal', 0)).toBe('total 0 products')
    expect(tn('en', 'overview.productsTotal', 1)).toBe('total 1 product')
    expect(tn('en', 'overview.productsTotal', 2)).toBe('total 2 products')
    expect(tn('en', 'pipeline.retries', 1)).toBe('1 retry')
    expect(tn('en', 'pipeline.retries', 0)).toBe('0 retries')
    expect(tn('en', 'rfm.customersCount', 1, { n: '1' })).toBe('1 customer')
    expect(tn('en', 'rfm.customersCount', 2, { n: '2' })).toBe('2 customers')
    expect(tn('en', 'rfm.perCustomerCount', 1, { n: '1' })).toBe('1 customer')
  })
  it('id: teks tidak berubah untuk 0/1/2', () => {
    for (const n of [0, 1, 2]) expect(tn('id', 'overview.productsTotal', n)).toBe(`total ${n} produk`)
    expect(tn('id', 'trend.describe', 1, { grain: 'Bulanan', from: 'a', to: 'b' })).toBe('Grafik batang tren revenue Bulanan, 1 titik, dari a sampai b.')
  })
  it('useT().n memakai bahasa aktif', () => {
    useLangStore.getState().setLang('en')
    const { result } = renderHook(() => useT())
    expect(result.current.n('overview.productsTotal', 1)).toBe('total 1 product')
    act(() => useLangStore.getState().setLang('id'))
    expect(result.current.n('overview.productsTotal', 1)).toBe('total 1 produk')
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
  it('localStorage berfungsi tetapi kosong: tidak jatuh ke memori (null)', () => {
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    safeStorage.setItem('k-memori', 'v') // masuk memori karena localStorage melempar
    set.mockRestore()
    expect(window.localStorage.getItem('k-memori')).toBeNull()
    expect(safeStorage.getItem('k-memori')).toBeNull()
    safeStorage.removeItem('k-memori')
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
    expect(t('en', 'layout.healthy')).toBe('Pipeline healthy')
    expect(t('en', 'layout.dataRange')).toBe('Data {from} → {to}') // param kurang dibiarkan
  })

  it('placeholder yang tidak terisi memicu peringatan sekali per kunci+param (non-produksi)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      t('id', 'rfm.shareOfAll')
      t('id', 'rfm.shareOfAll', {})
      const msgs = warn.mock.calls.map((c) => String(c[0]))
      expect(msgs.filter((m) => m.includes('rfm.shareOfAll') && m.includes('"pct"'))).toHaveLength(1)
      warn.mockClear()
      t('id', 'rfm.shareOfAll', { pct: '5%' })
      expect(warn).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })

  it('nama param warisan prototipe ("toString") tidak dianggap terisi', () => {
    const orig = CATALOG.id['common.retry']
    CATALOG.id['common.retry'] = 'x {toString} y'
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      expect(t('id', 'common.retry', {})).toBe('x {toString} y')
      expect(warn).toHaveBeenCalled()
    } finally {
      CATALOG.id['common.retry'] = orig
      warn.mockRestore()
    }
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
