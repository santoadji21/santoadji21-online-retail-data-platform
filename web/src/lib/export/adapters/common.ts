import { t, type Lang } from '../../../i18n'
import type { ExportMeta } from '../types'

/** Batas data proyek; dipakai untuk rentang bawaan dan catatan parsial. */
export const DATA_FROM = '2009-12-01'
export const DATA_TO = '2011-12-09'
/** Desember 2011 parsial: data berhenti 2011-12-09. */
const PARTIAL_FROM = '2011-12-01'

export interface ExportContext {
  lang: Lang
  from?: string
  to?: string
  countries?: readonly string[]
  /** Rentang data dari API (kpis.dataFrom/dataTo); bawaan batas proyek. */
  dataFrom?: string
  dataTo?: string
  /** Waktu pembuatan; disuntik supaya tes stabil. */
  now?: Date
}

/** Rentang aktif: yang dipilih pengguna, atau seluruh rentang data. */
export function activeRange(c: ExportContext): { from: string; to: string } {
  return { from: c.from ?? c.dataFrom ?? DATA_FROM, to: c.to ?? c.dataTo ?? DATA_TO }
}

/** Meta bersama semua ekspor: rentang data, mata uang, filter aktif, catatan parsial, waktu pembuatan. */
export function baseMeta(c: ExportContext, extra: ExportMeta[] = []): ExportMeta[] {
  const tr = (k: Parameters<typeof t>[1]) => t(c.lang, k)
  const { from, to } = activeRange(c)
  const out: ExportMeta[] = [
    { label: tr('export.metaRange'), value: `${c.dataFrom ?? DATA_FROM} - ${c.dataTo ?? DATA_TO}` },
    { label: tr('export.metaCurrency'), value: tr('export.currencyGbp') },
    { label: tr('export.metaPeriod'), value: `${from} - ${to}` },
    { label: tr('export.metaCountries'), value: c.countries && c.countries.length > 0 ? c.countries.join(', ') : tr('export.all') },
    ...extra,
  ]
  if (to >= PARTIAL_FROM) out.push({ label: tr('export.metaPartial'), value: tr('export.partialNote') })
  const stamp = (c.now ?? new Date()).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
  out.push({ label: tr('export.metaGenerated'), value: stamp })
  return out
}
