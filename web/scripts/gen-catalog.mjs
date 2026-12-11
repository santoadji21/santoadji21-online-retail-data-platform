// Membangkitkan web/src/catalog/catalog.ts dari contracts/*.odcs.yaml dan dbt/models/gold/schema.yml.
//
//   node web/scripts/gen-catalog.mjs        (atau: make catalog-gen)
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseContract, parseDbtModels, uncontracted } from './catalog-parse.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const contractsDir = join(root, 'contracts')
const out = resolve(here, '../src/catalog/catalog.ts')

try {
  const files = readdirSync(contractsDir).filter((f) => f.endsWith('.odcs.yaml')).sort()
  if (files.length === 0) throw new Error(`tidak ada kontrak di ${contractsDir}`)
  const tables = files.flatMap((f) => parseContract(readFileSync(join(contractsDir, f), 'utf8'), f).map((t) => ({ ...t, contract: f })))
  const names = tables.map((t) => t.name)
  if (new Set(names).size !== names.length) throw new Error('nama tabel ganda antar kontrak')
  const models = parseDbtModels(readFileSync(join(root, 'dbt/models/gold/schema.yml'), 'utf8'))
  const loose = uncontracted(models, names)

  const header = `// DIBANGKITKAN oleh web/scripts/gen-catalog.mjs dari contracts/*.odcs.yaml dan dbt/models/gold/schema.yml (make catalog-gen). Jangan diedit tangan.\n`
  const body = `export interface CatalogColumn { name: string; logicalType: string; physicalType: string; description: string; required: boolean; unique: boolean; primaryKey: boolean }
export interface CatalogRule { name: string; type: string; description: string; check: string }
export interface CatalogTable {
  name: string
  layer: 'bronze' | 'silver' | 'gold'
  version: string
  status: string
  description: string
  purpose: string
  limitations: string
  contract: string
  columns: CatalogColumn[]
  quality: CatalogRule[]
}
export interface UncontractedGold { name: string; description: string }

export const CATALOG_TABLES: CatalogTable[] = ${JSON.stringify(tables, null, 2)}

export const UNCONTRACTED_GOLD: UncontractedGold[] = ${JSON.stringify(loose, null, 2)}
`
  writeFileSync(out, header + body)
  console.log(`ditulis ${out}: ${tables.length} tabel bersertifikat, ${loose.length} tabel gold tanpa kontrak`)
} catch (e) {
  console.error(`gen-catalog gagal: ${e.message}`)
  process.exit(1)
}
