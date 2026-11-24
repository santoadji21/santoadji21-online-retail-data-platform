import { create } from 'zustand'
import { CATALOG, type MessageKey } from './messages'
import { DEFAULT_LANG, LANGS, defineMessages, type Lang } from './core'

export { defineMessages, LANGS, DEFAULT_LANG }
export type { Lang, MessageKey }

export const LANG_STORAGE_KEY = 'retail-bi-lang'

const isLang = (v: unknown): v is Lang => v === 'id' || v === 'en'

/** Urutan: ?lang= (dibaca sekali, tidak ditulis balik) -> localStorage -> default `id`. Tanpa deteksi browser. */
export function resolveInitialLang(): Lang {
  if (typeof window === 'undefined') return DEFAULT_LANG
  try {
    const q = new URLSearchParams(window.location.search).get('lang')
    if (isLang(q)) return q
  } catch {
    /* abaikan */
  }
  try {
    const s = window.localStorage.getItem(LANG_STORAGE_KEY)
    if (isLang(s)) return s
  } catch {
    /* localStorage bisa melempar atau kosong */
  }
  return DEFAULT_LANG
}

function applyDocumentLang(lang: Lang) {
  if (typeof document !== 'undefined') document.documentElement.lang = lang
}

interface LangState {
  lang: Lang
  setLang: (lang: Lang) => void
}

export const useLangStore = create<LangState>((set) => ({
  lang: resolveInitialLang(),
  setLang: (lang) => {
    if (!isLang(lang)) return
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang)
    } catch {
      /* abaikan */
    }
    applyDocumentLang(lang)
    set({ lang })
  },
}))
applyDocumentLang(useLangStore.getState().lang)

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
