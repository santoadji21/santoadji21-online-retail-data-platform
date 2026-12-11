import { t, type Lang } from '../../../i18n'
import type { DqRow } from '../../../components/DqTable'
import { DATA_FROM, DATA_TO } from './common'
import { buildFilename } from '../filename'
import type { ExportMeta, ExportTable } from '../types'

/** Hasil cek kualitas data sesuai baris yang tampil (sudah disaring status atau pencarian di layar). */
export function dqTable(rows: readonly DqRow[], c: { lang: Lang; dataFrom?: string; dataTo?: string; now?: Date }): ExportTable {
  const tr = (k: Parameters<typeof t>[1]) => t(c.lang, k)
  const meta: ExportMeta[] = [
    { label: tr('export.metaRange'), value: `${c.dataFrom ?? DATA_FROM} - ${c.dataTo ?? DATA_TO}` },
    ...(rows[0] ? [{ label: tr('export.metaRun'), value: rows[0].runId }] : []),
    { label: tr('export.metaGenerated'), value: (c.now ?? new Date()).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' },
  ]
  return {
    title: tr('export.titleDq'),
    filename: buildFilename('pipeline-dq'),
    meta,
    columns: [
      { key: 'check', header: tr('pipeline.colCheck'), type: 'text' },
      { key: 'status', header: tr('pipeline.colStatus'), type: 'text' },
      { key: 'expected', header: tr('pipeline.colExpected'), type: 'number' },
      { key: 'actual', header: tr('pipeline.colActual'), type: 'number' },
    ],
    rows: rows.map((r) => ({ check: r.checkName, status: r.status, expected: r.expected ?? null, actual: r.actual ?? null })),
  }
}
