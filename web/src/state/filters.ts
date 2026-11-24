import { create } from 'zustand'
import { DEFAULT_FILTERS, parseFilters, serializeFilters, type FiltersState } from '../lib/url'

export type { FiltersState, Grain } from '../lib/url'

interface FiltersActions {
  set: (patch: Partial<FiltersState>) => void
  reset: () => void
}

export const useFiltersStore = create<FiltersState & FiltersActions>((set) => ({
  ...parseFilters(typeof window === 'undefined' ? '' : window.location.search),
  set: (patch) => set(patch),
  reset: () => set({ ...DEFAULT_FILTERS, from: undefined, to: undefined }),
}))

function toFilters(s: FiltersState): FiltersState {
  return { from: s.from, to: s.to, grain: s.grain, countries: s.countries, compareLastYear: s.compareLastYear }
}

let stopSync: (() => void) | undefined

/**
 * Sinkron dua arah store <-> URL. Idempoten: pemanggilan ulang (mis. HMR) melepas
 * sinkron sebelumnya lebih dulu. Mengembalikan disposer.
 */
export function startUrlSync(): () => void {
  stopSync?.()

  // Store -> URL: replaceState (bukan push) supaya riwayat browser tidak penuh.
  // Hanya menulis bila berbeda, sehingga tidak ada loop dengan popstate.
  const unsubscribe = useFiltersStore.subscribe((state) => {
    const search = serializeFilters(toFilters(state))
    if (search !== window.location.search) {
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${search}${window.location.hash}`)
    }
  })
  // URL -> store: back/forward membaca ulang query string.
  const onPopState = () => {
    useFiltersStore.setState({ ...DEFAULT_FILTERS, from: undefined, to: undefined, ...parseFilters(window.location.search) })
  }
  window.addEventListener('popstate', onPopState)

  const stop = () => {
    unsubscribe()
    window.removeEventListener('popstate', onPopState)
    if (stopSync === stop) stopSync = undefined
  }
  stopSync = stop
  return stop
}

if (typeof window !== 'undefined') {
  startUrlSync()
  import.meta.hot?.dispose(() => stopSync?.())
}
