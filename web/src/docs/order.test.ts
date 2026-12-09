import { describe, expect, it } from 'vitest'
import { MCP_CATALOG } from './mcpCatalog'
import { DOC_PAGES, neighbours } from './order'

describe('urutan baca docs', () => {
  it('memuat 5 halaman tetap dan semua 23 tool, tanpa path ganda', () => {
    expect(DOC_PAGES).toHaveLength(5 + 23)
    expect(new Set(DOC_PAGES.map((p) => p.path)).size).toBe(DOC_PAGES.length)
  })
  it('urutan tool mengikuti sidebar', () => {
    const tools = DOC_PAGES.filter((p) => p.path.startsWith('/docs/tools/')).map((p) => p.path.split('/').pop())
    expect(tools).toEqual(MCP_CATALOG.flatMap((g) => g.tools.map((x) => x.name)))
  })
  it('ujung urutan tidak punya tetangga di sisi luarnya; halaman tak dikenal tanpa tetangga', () => {
    expect(neighbours('/docs').prev).toBeNull()
    expect(neighbours('/docs').next?.path).toBe('/docs/platform')
    expect(neighbours(DOC_PAGES[DOC_PAGES.length - 1].path).next).toBeNull()
    expect(neighbours('/docs/tools/tidak_ada')).toEqual({ prev: null, next: null })
  })
  it('garis miring penutup tidak mengubah hasil', () => {
    expect(neighbours('/docs/connect/').prev?.path).toBe('/docs/mcp')
  })
})
