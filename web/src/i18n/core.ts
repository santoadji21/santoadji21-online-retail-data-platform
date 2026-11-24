/** Tipe dan helper murni i18n (tanpa React/zustand) supaya berkas pesan tidak membuat impor melingkar. */
export type Lang = 'id' | 'en'
export const LANGS: readonly Lang[] = ['id', 'en']
export const DEFAULT_LANG: Lang = 'id'

type Dict = Record<string, string>

/**
 * Mendefinisikan pesan satu domain. `en` wajib memuat kunci yang PERSIS sama dengan `id`
 * (kurang atau lebih menjadi galat kompilasi).
 */
export function defineMessages<const D extends Dict>(m: { id: D; en: { [K in keyof D]: string } }): { id: D; en: { [K in keyof D]: string } } {
  return m
}
