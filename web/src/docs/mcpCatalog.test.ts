import { describe, expect, it } from 'vitest'
import { MCP_CATALOG } from './mcpCatalog'

const tools = MCP_CATALOG.flatMap((g) => g.tools)

describe('katalog tool MCP (dibangkitkan dari server)', () => {
  it('memuat 23 tool dengan nama unik', () => {
    expect(tools).toHaveLength(23)
    expect(new Set(tools.map((x) => x.name)).size).toBe(23)
  })
  it('semua tool read-only dan punya deskripsi', () => {
    for (const x of tools) {
      expect(x.readOnly, x.name).toBe(true)
      expect(x.description.length, x.name).toBeGreaterThan(20)
    }
  })
  it('terjemahan Inggris lengkap untuk tool dan argumen, dan berbeda dari teks Indonesia', () => {
    for (const x of tools) {
      expect(x.descriptionEn.length, x.name).toBeGreaterThan(20)
      expect(x.descriptionEn, x.name).not.toBe(x.description)
      for (const a of x.args) {
        expect(a.descriptionEn.length, `${x.name}.${a.name}`).toBeGreaterThan(3)
        // Nilai yang berupa identifier (enum, nama kolom) boleh sama; teks bebas harus diterjemahkan.
        if (a.description.split(' ').length > 3) expect(a.descriptionEn, `${x.name}.${a.name}`).not.toBe(a.description)
      }
    }
  })
  it('terjemahan tidak memuat kata-kata Indonesia yang tersisa', () => {
    const id = /\b(tanggal|bawaan|jumlah|negara|nama|opsional|kosong|atau|untuk|yang|dengan|dari|pada|tidak|berarti)\b/i
    for (const x of tools) {
      expect(x.descriptionEn, x.name).not.toMatch(id)
      for (const a of x.args) expect(a.descriptionEn, `${x.name}.${a.name}`).not.toMatch(id)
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
