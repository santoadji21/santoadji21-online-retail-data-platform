import { describe, expect, it } from 'vitest'
import { MCP_CATALOG } from './mcpCatalog'

const tools = MCP_CATALOG.flatMap((g) => g.tools)

describe('katalog tool MCP (dibangkitkan dari server)', () => {
  it('memuat 21 tool dengan nama unik', () => {
    expect(tools).toHaveLength(21)
    expect(new Set(tools.map((x) => x.name)).size).toBe(21)
  })
  it('semua tool read-only dan punya deskripsi', () => {
    for (const x of tools) {
      expect(x.readOnly, x.name).toBe(true)
      expect(x.description.length, x.name).toBeGreaterThan(20)
    }
  })
  it('contoh argumen hanya memakai argumen yang ada dan memuat semua yang wajib', () => {
    for (const x of tools) {
      const names = x.args.map((a) => a.name)
      for (const k of Object.keys(x.example)) expect(names, `${x.name}.${k}`).toContain(k)
      for (const a of x.args.filter((y) => y.required)) expect(Object.keys(x.example), `${x.name}.${a.name}`).toContain(a.name)
    }
  })
})
