// Membangkitkan web/src/docs/mcpCatalog.ts dari server MCP sungguhan: membangun biner api/cmd/mcp,
// menjalankannya lewat stdio, lalu meminta tools/list. Nama, deskripsi, dan skema argumen karena itu
// selalu sama dengan yang dilihat klien MCP. Hanya pengelompokan dan contoh argumen yang ditulis tangan di sini.
//
//   node web/scripts/gen-mcp-catalog.mjs        (atau: make docs-gen)
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { EN } from './mcp-catalog-en.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const api = resolve(here, '../../api')
const out = resolve(here, '../src/docs/mcpCatalog.ts')

/** Urutan grup di sidebar, dan tool di dalamnya. */
const GROUPS = [
  { id: 'summary', tools: ['get_data_coverage', 'get_kpis', 'get_sales_trend', 'search', 'fetch'] },
  { id: 'products', tools: ['get_top_products', 'compare_periods', 'get_basket_pairs', 'get_product_companions'] },
  { id: 'countries', tools: ['list_countries', 'get_top_countries', 'get_country_profile', 'compare_countries', 'get_continent_breakdown', 'get_country_retention'] },
  { id: 'customers', tools: ['get_rfm_segments', 'get_segment_transitions', 'get_new_customers', 'get_customer_clusters', 'get_churn_overview'] },
  { id: 'analytics', tools: ['get_growth_bridge', 'get_year_forecast'] },
  { id: 'pipeline', tools: ['get_pipeline_runs', 'get_data_quality', 'get_rejects_by_reason'] },
]

/** Contoh argumen (nilai yang sah menurut deskripsi skema; bukan hasil nyata). */
const EXAMPLES = {
  get_data_coverage: {},
  get_kpis: { from: '2011-01-01', to: '2011-11-30' },
  get_sales_trend: { grain: 'QUARTER', countries: ['Germany'] },
  get_top_products: { sort: 'orders', limit: 5 },
  compare_periods: { entity: 'product', a_from: '2010-01-01', a_to: '2010-12-31', b_from: '2011-01-01', b_to: '2011-12-09', country: 'United Kingdom', limit: 10 },
  get_basket_pairs: { sort: 'LIFT', min_pair_orders: 30, limit: 10 },
  get_product_companions: { stock_code: '85123A', limit: 5 },
  list_countries: { continent: 'Europe' },
  get_top_countries: { metric: 'customers', limit: 3 },
  get_country_profile: { country: 'Germany' },
  compare_countries: { countries: ['Germany', 'France'] },
  get_continent_breakdown: { exclude_uk: true },
  get_country_retention: { country: 'Germany' },
  get_rfm_segments: {},
  get_segment_transitions: {},
  get_new_customers: { country: 'United Kingdom', grain: 'quarter' },
  get_growth_bridge: {},
  get_year_forecast: {},
  get_pipeline_runs: { last: 5 },
  get_data_quality: {},
  get_rejects_by_reason: {},
  get_customer_clusters: {},
  get_churn_overview: {},
  search: { query: 'Germany' },
  fetch: { id: 'country:Germany' },
}

function typeOf(s) {
  const t = Array.isArray(s.type) ? s.type.filter((x) => x !== 'null') : [s.type]
  if (t[0] === 'array') return `${s.items?.type ?? 'any'}[]`
  return t[0] ?? 'any'
}

const dir = mkdtempSync(join(tmpdir(), 'mcp-catalog-'))
const bin = join(dir, 'bi-mcp')
execFileSync('go', ['build', '-o', bin, './cmd/mcp'], { cwd: api, stdio: 'inherit' })

const child = spawn(bin, ['--transport', 'stdio'], { env: { ...process.env, MCP_AUTH: 'none' }, stdio: ['pipe', 'pipe', 'inherit'] })
const send = (m) => child.stdin.write(`${JSON.stringify(m)}\n`)
let buf = ''
const tools = await new Promise((ok, fail) => {
  const timer = setTimeout(() => fail(new Error('tools/list tidak dijawab dalam 15 dtk')), 15000)
  child.stdout.on('data', (c) => {
    buf += c
    for (const line of buf.split('\n')) {
      if (!line.trim()) continue
      let m
      try { m = JSON.parse(line) } catch { continue }
      if (m.id === 2) { clearTimeout(timer); ok(m.result.tools) }
    }
  })
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'gen-mcp-catalog', version: '1' } } })
  send({ jsonrpc: '2.0', method: 'notifications/initialized' })
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
})
child.kill()

const byName = new Map(tools.map((t) => [t.name, t]))
const listed = GROUPS.flatMap((g) => g.tools)
const missing = listed.filter((n) => !byName.has(n))
const extra = tools.map((t) => t.name).filter((n) => !listed.includes(n))
if (missing.length || extra.length) throw new Error(`pengelompokan tidak cocok dengan server. hilang: ${missing} ; belum dikelompokkan: ${extra}`)
for (const n of listed) if (!(n in EXAMPLES)) throw new Error(`contoh argumen untuk ${n} belum ada`)
// Terjemahan Inggris wajib lengkap: setiap tool dan setiap argumennya, tanpa yang berlebih.
for (const n of listed) {
  const en = EN[n]
  if (!en || !en.description) throw new Error(`terjemahan Inggris deskripsi ${n} belum ada (scripts/mcp-catalog-en.mjs)`)
  const argNames = Object.keys(byName.get(n).inputSchema.properties ?? {})
  for (const a of argNames) if (!en.args?.[a]) throw new Error(`terjemahan Inggris argumen ${n}.${a} belum ada`)
  for (const a of Object.keys(en.args ?? {})) if (!argNames.includes(a)) throw new Error(`terjemahan Inggris berlebih: ${n}.${a} tidak ada di server`)
}
for (const n of Object.keys(EN)) if (!listed.includes(n)) throw new Error(`terjemahan Inggris untuk tool yang tidak ada: ${n}`)

const catalog = GROUPS.map((g) => ({
  id: g.id,
  tools: g.tools.map((name) => {
    const t = byName.get(name)
    const props = t.inputSchema.properties ?? {}
    const required = new Set(t.inputSchema.required ?? [])
    return {
      name,
      description: t.description,
      descriptionEn: EN[name].description,
      readOnly: t.annotations?.readOnlyHint === true,
      args: Object.entries(props).map(([k, s]) => ({ name: k, type: typeOf(s), required: required.has(k), description: s.description ?? '', descriptionEn: EN[name].args[k] })),
      example: EXAMPLES[name],
    }
  }),
}))

const header = `// DIBANGKITKAN oleh web/scripts/gen-mcp-catalog.mjs dari tools/list server MCP (make docs-gen). Jangan diedit tangan.\n`
const body = `export interface DocArg { name: string; type: string; required: boolean; description: string; descriptionEn: string }
export interface DocTool { name: string; description: string; descriptionEn: string; readOnly: boolean; args: DocArg[]; example: Record<string, unknown> }
export interface DocGroup { id: 'summary' | 'products' | 'countries' | 'customers' | 'analytics' | 'pipeline'; tools: DocTool[] }

export const MCP_CATALOG: DocGroup[] = ${JSON.stringify(catalog, null, 2)}
`
writeFileSync(out, header + body)
console.log(`ditulis ${out}: ${listed.length} tool`)
