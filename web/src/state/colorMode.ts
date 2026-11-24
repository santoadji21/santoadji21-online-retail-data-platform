import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'

export type ColorMode = 'light' | 'dark'
export const COLOR_MODE_STORAGE_KEY = 'retail-bi-color-mode'

const isMode = (v: unknown): v is ColorMode => v === 'light' || v === 'dark'

/** localStorage bisa melempar galat (jendela privat, data situs diblokir): jatuh ke memori. */
const safeStorage: StateStorage = {
  getItem: (k) => {
    try { return localStorage.getItem(k) } catch { return null }
  },
  setItem: (k, v) => {
    try { localStorage.setItem(k, v) } catch { /* abaikan */ }
  },
  removeItem: (k) => {
    try { localStorage.removeItem(k) } catch { /* abaikan */ }
  },
}

function systemMode(): ColorMode {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

/** Menerapkan mode ke elemen akar: kelas `dark` (kondisi `_dark` tema) dan `color-scheme` untuk kontrol bawaan. */
export function applyColorMode(mode: ColorMode) {
  const root = document.documentElement
  root.classList.toggle('dark', mode === 'dark')
  root.style.colorScheme = mode
}

interface ColorModeState {
  mode: ColorMode
  setMode: (m: ColorMode) => void
  toggle: () => void
}

/**
 * Mode warna disimpan lewat zustand persist (kunci `retail-bi-color-mode`). Tanpa pilihan tersimpan,
 * mengikuti preferensi sistem (`prefers-color-scheme`) saat dimuat pertama kali.
 */
export const useColorModeStore = create<ColorModeState>()(
  persist(
    (set, get) => ({
      mode: systemMode(),
      setMode: (mode) => {
        if (isMode(mode)) set({ mode })
      },
      toggle: () => set({ mode: get().mode === 'dark' ? 'light' : 'dark' }),
    }),
    {
      name: COLOR_MODE_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => ({ mode: s.mode }),
      merge: (persisted, current) => {
        const m = (persisted as { mode?: unknown } | null)?.mode
        return { ...current, mode: isMode(m) ? m : current.mode }
      },
    },
  ),
)
applyColorMode(useColorModeStore.getState().mode)
useColorModeStore.subscribe((s) => applyColorMode(s.mode))
