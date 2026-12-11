// Pengurai murni untuk gen-catalog.mjs (dipisah agar bisa diuji): teks kontrak ODCS dan schema.yml dbt -> data katalog.
// Gagal keras (throw) bila kontrak tidak punya nama tabel atau kolom yang bisa dibaca; tidak ada nilai bawaan karangan.
import { parse } from 'yaml'

const str = (v) => (typeof v === 'string' ? v.trim() : '')

function fail(file, msg) {
  throw new Error(`${file}: ${msg}`)
}

function qualityRule(q) {
  const name = str(q.name) || str(q.metric)
  const parts = []
  for (const k of ['mustBe', 'mustBeGreaterThan', 'mustBeGreaterOrEqualTo', 'mustBeLessThan', 'mustBeLessOrEqualTo', 'mustNotBe']) {
    if (q[k] !== undefined) parts.push(`${k} ${q[k]}`)
  }
  return { name, type: str(q.type), description: str(q.description), check: parts.join(', ') }
}

/** Satu berkas kontrak ODCS -> daftar tabel bersertifikat (satu per elemen `schema`). */
export function parseContract(text, file = '(kontrak)') {
  let doc
  try { doc = parse(text) } catch (e) { fail(file, `YAML tidak valid: ${e.message}`) }
  if (!doc || typeof doc !== 'object') fail(file, 'isi kontrak kosong atau bukan objek')
  if (!Array.isArray(doc.schema) || doc.schema.length === 0) fail(file, 'tidak ada elemen schema')
  const serverType = str(doc.servers?.[0]?.type)
  const serverSchema = str(doc.servers?.[0]?.schema)
  return doc.schema.map((t, ti) => {
    const name = str(t?.name)
    if (!name) fail(file, `schema[${ti}] tanpa nama tabel`)
    if (!Array.isArray(t.properties) || t.properties.length === 0) fail(file, `tabel ${name} tanpa kolom`)
    const columns = t.properties.map((p, pi) => {
      const cname = str(p?.name)
      if (!cname) fail(file, `tabel ${name}: kolom ke-${pi} tanpa nama`)
      return {
        name: cname,
        logicalType: str(p.logicalType),
        physicalType: str(p.physicalType),
        description: str(p.description),
        required: p.required === true,
        unique: p.unique === true,
        primaryKey: p.primaryKey === true,
      }
    })
    return {
      name,
      // Lapisan medallion: berkas S3 (MinIO) = silver; tabel Postgres mengikuti schema-nya (bronze/silver/gold).
      layer: serverType === 's3' ? 'silver' : ['bronze', 'silver', 'gold'].includes(serverSchema) ? serverSchema : 'gold',
      version: str(doc.version),
      status: str(doc.status),
      description: str(t.description),
      purpose: str(doc.description?.purpose),
      limitations: str(doc.description?.limitations),
      columns,
      quality: (t.quality ?? []).map(qualityRule),
    }
  })
}

/** schema.yml dbt -> model {name, description}. */
export function parseDbtModels(text, file = 'schema.yml') {
  let doc
  try { doc = parse(text) } catch (e) { fail(file, `YAML tidak valid: ${e.message}`) }
  if (!Array.isArray(doc?.models)) fail(file, 'tidak ada daftar models')
  return doc.models.map((m, i) => {
    const name = str(m?.name)
    if (!name) fail(file, `models[${i}] tanpa nama`)
    return { name, description: str(m.description) }
  })
}

/** Mart dbt yang namanya tidak ada di antara tabel bersertifikat. */
export function uncontracted(models, certifiedNames) {
  const have = new Set(certifiedNames)
  return models.filter((m) => !have.has(m.name)).sort((a, b) => a.name.localeCompare(b.name))
}
