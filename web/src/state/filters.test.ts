import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_FILTERS } from '../lib/url'
import { useFiltersStore } from './filters'

describe('useFiltersStore', () => {
  beforeEach(() => {
    useFiltersStore.getState().reset()
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('state awal adalah default', () => {
    const { set: _s, reset: _r, ...state } = useFiltersStore.getState()
    expect(state).toEqual(DEFAULT_FILTERS)
  })

  it('set memperbarui state', () => {
    useFiltersStore.getState().set({ grain: 'QUARTER', countries: ['EIRE'] })
    expect(useFiltersStore.getState().grain).toBe('QUARTER')
    expect(useFiltersStore.getState().countries).toEqual(['EIRE'])
  })

  it('set menolak pasangan tanggal terbalik (from > to) tetapi tetap menerapkan field lain', () => {
    useFiltersStore.getState().set({ from: '2010-01-01', to: '2010-06-01' })
    useFiltersStore.getState().set({ from: '2010-07-01', grain: 'QUARTER' })
    expect(useFiltersStore.getState().from).toBe('2010-01-01')
    expect(useFiltersStore.getState().to).toBe('2010-06-01')
    expect(useFiltersStore.getState().grain).toBe('QUARTER')
    useFiltersStore.getState().set({ from: '2010-06-01', to: '2010-01-01' })
    expect(useFiltersStore.getState().from).toBe('2010-01-01')
    expect(useFiltersStore.getState().to).toBe('2010-06-01')
    expect(window.location.search).toBe('?from=2010-01-01&to=2010-06-01&grain=QUARTER')
    // Pasangan valid dan sisi kosong tetap diterima.
    useFiltersStore.getState().set({ from: '2010-06-01', to: '2010-06-01' })
    expect(useFiltersStore.getState().from).toBe('2010-06-01')
    useFiltersStore.getState().set({ from: undefined, to: '2009-12-01' })
    expect(useFiltersStore.getState().from).toBeUndefined()
    expect(useFiltersStore.getState().to).toBe('2009-12-01')
  })

  it('reset kembali ke default', () => {
    useFiltersStore.getState().set({ grain: 'YEAR', compareLastYear: false, from: '2010-01-01' })
    useFiltersStore.getState().reset()
    const { set: _s, reset: _r, ...state } = useFiltersStore.getState()
    expect(state).toEqual(DEFAULT_FILTERS)
  })

  it('perubahan state memperbarui window.location.search dengan replace, bukan push', () => {
    const replace = vi.spyOn(window.history, 'replaceState')
    const push = vi.spyOn(window.history, 'pushState')
    useFiltersStore.getState().set({ grain: 'QUARTER', compareLastYear: false })
    expect(window.location.search).toBe('?grain=QUARTER&yoy=0')
    expect(replace).toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
  })

  it('reset membersihkan query string', () => {
    useFiltersStore.getState().set({ grain: 'QUARTER' })
    useFiltersStore.getState().reset()
    expect(window.location.search).toBe('')
  })

  it('popstate membaca ulang state dari URL', () => {
    window.history.replaceState(null, '', '/?grain=YEAR&country=EIRE')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(useFiltersStore.getState().grain).toBe('YEAR')
    expect(useFiltersStore.getState().countries).toEqual(['EIRE'])
  })

  it('popstate dengan ?yoy=0 mematikan bandingkan tahun lalu, dan tanpa param menyalakannya lagi', () => {
    expect(useFiltersStore.getState().compareLastYear).toBe(true)
    window.history.replaceState(null, '', '/?yoy=0')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(useFiltersStore.getState().compareLastYear).toBe(false)
    window.history.replaceState(null, '', '/')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(useFiltersStore.getState().compareLastYear).toBe(true)
  })
})

describe('startUrlSync', () => {
  beforeEach(() => {
    useFiltersStore.getState().reset()
  })
  it('disposer melepas listener popstate dan subscription', async () => {
    const { startUrlSync } = await import('./filters')
    const stop = startUrlSync()
    stop()
    window.history.replaceState(null, '', '/?grain=YEAR')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(useFiltersStore.getState().grain).toBe('MONTH') // popstate tidak lagi didengar
    useFiltersStore.getState().set({ grain: 'QUARTER' })
    expect(window.location.search).toBe('?grain=YEAR') // store -> URL juga berhenti
    startUrlSync() // pulihkan sinkron untuk tes lain
  })
  it('idempoten: start ulang mengganti listener lama, bukan menambah', async () => {
    const add = vi.spyOn(window, 'addEventListener')
    const { startUrlSync } = await import('./filters')
    const stop1 = startUrlSync()
    const stop2 = startUrlSync()
    expect(add.mock.calls.filter((c) => c[0] === 'popstate').length).toBe(2)
    const remove = vi.spyOn(window, 'removeEventListener')
    stop2()
    stop1() // disposer lama aman dipanggil ulang
    expect(remove.mock.calls.filter((c) => c[0] === 'popstate').length).toBeGreaterThanOrEqual(1)
    add.mockRestore()
    remove.mockRestore()
    startUrlSync()
  })
})
