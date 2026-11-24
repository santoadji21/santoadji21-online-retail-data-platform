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
    useFiltersStore.getState().set({ grain: 'DAY', countries: ['EIRE'] })
    expect(useFiltersStore.getState().grain).toBe('DAY')
    expect(useFiltersStore.getState().countries).toEqual(['EIRE'])
  })

  it('reset kembali ke default', () => {
    useFiltersStore.getState().set({ grain: 'YEAR', compareLastYear: true, from: '2010-01-01' })
    useFiltersStore.getState().reset()
    const { set: _s, reset: _r, ...state } = useFiltersStore.getState()
    expect(state).toEqual(DEFAULT_FILTERS)
  })

  it('perubahan state memperbarui window.location.search dengan replace, bukan push', () => {
    const replace = vi.spyOn(window.history, 'replaceState')
    const push = vi.spyOn(window.history, 'pushState')
    useFiltersStore.getState().set({ grain: 'WEEK_RETAIL', compareLastYear: true })
    expect(window.location.search).toBe('?grain=WEEK_RETAIL&yoy=1')
    expect(replace).toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
  })

  it('reset membersihkan query string', () => {
    useFiltersStore.getState().set({ grain: 'DAY' })
    useFiltersStore.getState().reset()
    expect(window.location.search).toBe('')
  })

  it('popstate membaca ulang state dari URL', () => {
    window.history.replaceState(null, '', '/?grain=YEAR&country=EIRE')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(useFiltersStore.getState().grain).toBe('YEAR')
    expect(useFiltersStore.getState().countries).toEqual(['EIRE'])
  })
})
