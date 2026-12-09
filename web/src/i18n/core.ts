/** Tipe dan helper murni i18n (tanpa React/zustand) supaya berkas pesan tidak membuat impor melingkar. */
export type Lang = 'id' | 'en'
export const LANGS: readonly Lang[] = ['id', 'en']
export const DEFAULT_LANG: Lang = 'id'

type Dict = Record<string, string>

/**
 * Mendefinisikan pesan satu domain. `en` wajib memuat kunci yang PERSIS sama dengan `id`:
 * kunci kurang, kunci berlebih (termasuk saat `en` dilewatkan sebagai variabel, atau `id` kosong
 * sementara `en` berisi kunci) menjadi galat kompilasi. `E` diambil dari `en` apa adanya, lalu
 * kunci di luar `id` dipetakan ke `never`.
 */
export function defineMessages<const D extends Dict, const E extends Dict>(m: {
  id: D
  en: E & { [K in keyof D]: string } & Record<Exclude<keyof E, keyof D>, never>
}): { id: D; en: E } {
  return m
}
