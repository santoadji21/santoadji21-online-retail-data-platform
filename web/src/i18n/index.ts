import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import { CATALOG, type MessageKey } from './messages'
import { DEFAULT_LANG, LANGS, defineMessages, type Lang } from './core'

export { defineMessages, LANGS, DEFAULT_LANG }
export type { Lang, MessageKey }

export const LANG_STORAGE_KEY = 'retail-bi-lang'

const isLang = (v: unknown): v is Lang => v === 'id' || v === 'en'

const memory = new Map<string, string>()

/** localStorage yang tidak pernah melempar; bila tidak tersedia, jatuh ke memori selama sesi. */
export const safeStorage: StateStorage = {
  getItem: (name) => {
    try {
      const v = window.localStorage.getItem(name)
      if (v !== null) return v
    } catch {
      /* private window, data situs diblokir, dll. */
    }
    return memory.get(name) ?? null
  },
  setItem: (name, value) => {
    memory.set(name, value)
    try {
      window.localStorage.setItem(name, value)
    } catch {
      /* tetap tersimpan di memori */
    }
  },
  removeItem: (name) => {
    memory.delete(name)
    try {
      window.localStorage.removeItem(name)
    } catch {
      /* abaikan */
    }
  },
}

function applyDocumentLang(lang: Lang) {
  if (typeof document !== 'undefined') document.documentElement.lang = lang
}

interface LangState {
  lang: Lang
  setLang: (lang: Lang) => void
}

/** Bahasa disimpan lewat zustand persist di localStorage (kunci `retail-bi-lang`); tanpa parameter URL. */
export const useLangStore = create<LangState>()(
  persist(
    (set) => ({
      lang: DEFAULT_LANG,
      setLang: (lang) => {
        if (isLang(lang)) set({ lang })
      },
    }),
    {
      name: LANG_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => ({ lang: s.lang }),
      migrate: (persisted) => ({ lang: isLang((persisted as { lang?: unknown } | null)?.lang) ? (persisted as { lang: Lang }).lang : DEFAULT_LANG }),
      merge: (persisted, current) => ({
        ...current,
        lang: isLang((persisted as { lang?: unknown } | null)?.lang) ? (persisted as { lang: Lang }).lang : DEFAULT_LANG,
      }),
    },
  ),
)
applyDocumentLang(useLangStore.getState().lang)
useLangStore.subscribe((s) => applyDocumentLang(s.lang))

/** Pembacaan non-hook untuk fungsi murni (formatter). */
export const getLang = (): Lang => useLangStore.getState().lang

/** Hook untuk komponen yang memanggil formatter tetapi tidak memakai useT: render ulang saat bahasa berganti. */
export const useLocale = (): Lang => useLangStore((s) => s.lang)

const warned = new Set<string>()
function warnOnce(key: string, lang: Lang) {
  if (import.meta.env?.PROD) return
  const id = `${lang}:${key}`
  if (warned.has(id)) return
  warned.add(id)
  console.warn(`[i18n] pesan "${key}" tidak ada untuk bahasa "${lang}"`)
}

export type TParams = Record<string, string | number>

/** Versi murni: bahasa aktif -> `id` -> kunci itu sendiri. Placeholder `{nama}` diisi dari params. */
export function t(lang: Lang, key: MessageKey, params?: TParams): string {
  let msg = CATALOG[lang][key]
  if (msg === undefined) {
    warnOnce(key, lang)
    msg = CATALOG.id[key] ?? key
  }
  if (!params) return msg
  return msg.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m))
}

export function useT(): (key: MessageKey, params?: TParams) => string {
  const lang = useLangStore((s) => s.lang)
  return (key, params) => t(lang, key, params)
}
