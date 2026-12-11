import { t, type Lang } from '../../../i18n'
import { trCatalog } from '../../../catalog/catalogEn'
import type { CatalogTable } from '../../../catalog/catalog'
import { buildFilename } from '../filename'
import type { ExportTable } from '../types'

/** Kolom satu tabel katalog; deskripsi mengikuti bahasa UI. Tanpa rentang tanggal (katalog bukan data penjualan). */
export function catalogTable(table: CatalogTable, c: { lang: Lang; now?: Date }): ExportTable {
  const tr = (k: Parameters<typeof t>[1]) => t(c.lang, k)
  const stamp = (c.now ?? new Date()).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
  return {
    title: t(c.lang, 'export.titleCatalog', { table: table.name }),
    filename: buildFilename(`katalog-${table.name}`),
    meta: [
      { label: tr('export.metaTable'), value: table.name },
      { label: tr('catalog.layerLabel'), value: table.layer },
      { label: tr('catalog.version'), value: table.version },
      { label: tr('catalog.status'), value: table.status },
      { label: tr('catalog.contractFile'), value: table.contract },
      { label: tr('export.metaGenerated'), value: stamp },
    ],
    columns: [
      { key: 'name', header: tr('catalog.colName'), type: 'text' },
      { key: 'type', header: tr('catalog.colType'), type: 'text' },
      { key: 'key', header: tr('export.colKey'), type: 'text' },
      { key: 'required', header: tr('export.colRequired'), type: 'text' },
      { key: 'description', header: tr('catalog.colDescription'), type: 'text' },
    ],
    rows: table.columns.map((col) => ({
      name: col.name,
      type: col.physicalType || col.logicalType,
      key: [col.primaryKey ? tr('export.keyPk') : '', col.unique ? tr('export.keyUnique') : ''].filter(Boolean).join(', '),
      required: col.required ? tr('export.yes') : tr('export.no'),
      description: col.description ? trCatalog(col.description, c.lang) : '',
    })),
  }
}
