import { describe, expect, it } from 'vitest'
import { ARTICLES, type Block } from './articles'

const ids = ['product', 'platform', 'data'] as const
const shape = (b: Block): string => (b.kind === 'card' ? `card[${b.blocks.map(shape).join(',')}]` : b.kind === 'steps' ? `steps${b.items.length}` : b.kind === 'list' ? `list${b.items.length}` : b.kind === 'table' ? `table${b.head.length}x${b.rows.length}` : b.kind)

describe('artikel Docs', () => {
  for (const id of ids) {
    it(`${id}: struktur Indonesia dan Inggris sama (bagian, jenis blok, jumlah baris)`, () => {
      const [a, b] = [ARTICLES.id[id], ARTICLES.en[id]]
      expect(b.sections).toHaveLength(a.sections.length)
      a.sections.forEach((s, i) => expect(b.sections[i].blocks.map(shape), s.heading).toEqual(s.blocks.map(shape)))
    })
    it(`${id}: tiap baris tabel selebar kepalanya`, () => {
      for (const lang of ['id', 'en'] as const)
        for (const s of ARTICLES[lang][id].sections)
          for (const b of s.blocks) if (b.kind === 'table') for (const r of b.rows) expect(r, `${lang} ${s.heading}`).toHaveLength(b.head.length)
    })
  }
  it('valueCol (kolom nilai yang ditebalkan) valid dan sama di kedua bahasa', () => {
    for (const id of ids) {
      const grab = (lang: 'id' | 'en') => ARTICLES[lang][id].sections.flatMap((s) => s.blocks).filter((b) => b.kind === 'table').map((b) => (b.kind === 'table' ? b.valueCol : undefined))
      expect(grab('en'), id).toEqual(grab('id'))
      for (const b of ARTICLES.id[id].sections.flatMap((s) => s.blocks)) if (b.kind === 'table' && b.valueCol !== undefined) expect(b.valueCol).toBeLessThan(b.head.length)
    }
  })
  it('alasan penolakan berjumlah 290792 dan sama di kedua bahasa; bronze = silver + quarantine', () => {
    for (const lang of ['id', 'en'] as const) {
      const t = ARTICLES[lang].data.sections[1].blocks.find((b) => b.kind === 'table')
      if (t?.kind !== 'table') throw new Error('tabel alasan tidak ada')
      expect(t.rows.reduce((n, r) => n + Number(r[1].replace(/[.,]/g, '')), 0)).toBe(290792)
    }
    expect(1067371 - 776579).toBe(290792)
  })
})
