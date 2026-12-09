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
      // localStorage bisa dibaca: hasilnya (termasuk null = belum ada nilai) adalah kebenaran.
      return window.localStorage.getItem(name)
    } catch {
      /* private window, data situs diblokir, dll.: pakai memori */
      return memory.get(name) ?? null
    }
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
function warnOnce(id: string, message: string) {
  if (import.meta.env?.PROD) return
  if (warned.has(id)) return
  warned.add(id)
  console.warn(message)
}
const warnMissing = (key: string, lang: Lang) => warnOnce(`${lang}:${key}`, `[i18n] pesan "${key}" tidak ada untuk bahasa "${lang}"`)

export type TParams = Record<string, string | number>

/** Versi murni: bahasa aktif -> `id` -> kunci itu sendiri. Placeholder `{nama}` diisi dari params; yang tidak terisi memicu peringatan (non-produksi). */
export function t(lang: Lang, key: MessageKey, params?: TParams): string {
  let msg = CATALOG[lang][key]
  if (msg === undefined) {
    warnMissing(key, lang)
    msg = CATALOG.id[key] ?? key
  }
  return msg.replace(/\{(\w+)\}/g, (m, name: string) => {
    if (params && Object.hasOwn(params, name)) return String(params[name])
    warnOnce(`param:${key}:${name}`, `[i18n] pesan "${key}" memerlukan param "${name}" yang tidak diberikan`)
    return m
  })
}

/** Kunci dasar pesan jamak: `x` untuk pasangan `x_one`/`x_other` di katalog. */
export type PluralKey = MessageKey extends infer K ? (K extends `${infer B}_other` ? B : never) : never

const pluralRules: Record<Lang, Intl.PluralRules> = { id: new Intl.PluralRules('id'), en: new Intl.PluralRules('en') }

/**
 * Pesan jamak: memilih `<key>_one` / `<key>_other` lewat Intl.PluralRules bahasa itu (id hanya punya
 * `other`, tetapi katalog tetap mendefinisikan kedua bentuk dengan teks sama supaya kunci identik).
 * `{count}` terisi otomatis dengan angka mentah; params dapat menimpanya (mis. angka terformat `{n}`).
 */
export function tn(lang: Lang, key: PluralKey, count: number, params?: TParams): string {
  const cat = pluralRules[lang].select(count)
  const full = (CATALOG[lang][`${key}_${cat}`] !== undefined ? `${key}_${cat}` : `${key}_other`) as MessageKey
  return t(lang, full, { count, ...params })
}

export type TFunction = ((key: MessageKey, params?: TParams) => string) & {
  /** Pesan jamak untuk bahasa aktif. */
  n: (key: PluralKey, count: number, params?: TParams) => string
}

export function useT(): TFunction {
  const lang = useLangStore((s) => s.lang)
  return Object.assign((key: MessageKey, params?: TParams) => t(lang, key, params), {
    n: (key: PluralKey, count: number, params?: TParams) => tn(lang, key, count, params),
  })
}
