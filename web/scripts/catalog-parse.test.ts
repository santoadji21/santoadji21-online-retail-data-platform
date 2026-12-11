import { describe, expect, it } from 'vitest'
// @ts-expect-error modul .mjs tanpa tipe
import { parseContract, parseDbtModels, uncontracted } from './catalog-parse.mjs'

const GOOD = `
version: 1.2.0
status: active
description: {purpose: tujuan, limitations: batas}
servers: [{server: postgres, type: postgres}]
schema:
  - name: t1
    description: tabel satu
    quality: [{type: library, metric: rowCount, mustBeGreaterThan: 0}]
    properties:
      - {name: a, logicalType: integer, physicalType: integer, required: true, primaryKey: true, description: kolom a}
`

describe('catalog-parse', () => {
  it('mengurai kontrak yang baik', () => {
    const [t] = parseContract(GOOD, 'x')
    expect(t).toMatchObject({ name: 't1', layer: 'gold', version: '1.2.0', status: 'active' })
    expect(t.columns[0]).toMatchObject({ name: 'a', required: true, primaryKey: true, unique: false })
    expect(t.quality[0]).toMatchObject({ name: 'rowCount', check: 'mustBeGreaterThan 0' })
  })
  it('server s3 berarti lapisan silver', () => {
    expect(parseContract(GOOD.replace('type: postgres', 'type: s3'), 'x')[0].layer).toBe('silver')
  })

  it('server postgres memakai schema-nya sebagai lapisan (bronze/silver/gold); tanpa schema = gold', () => {
    for (const layer of ['bronze', 'silver', 'gold']) {
      expect(parseContract(GOOD.replace('type: postgres}', `type: postgres, schema: ${layer}}`), 'x')[0].layer).toBe(layer)
    }
  })
  it('gagal tanpa nama tabel, tanpa kolom, tanpa nama kolom, tanpa schema, atau YAML rusak', () => {
    expect(() => parseContract(GOOD.replace('name: t1', 'foo: t1'), 'x')).toThrow(/tanpa nama tabel/)
    expect(() => parseContract(GOOD.replace(/properties:[\s\S]*$/, 'properties: []'), 'x')).toThrow(/tanpa kolom/)
    expect(() => parseContract(GOOD.replace('name: a,', ''), 'x')).toThrow(/tanpa nama/)
    expect(() => parseContract('version: 1', 'x')).toThrow(/tidak ada elemen schema/)
    expect(() => parseContract('a: [', 'x')).toThrow(/YAML tidak valid/)
    expect(() => parseContract('', 'x')).toThrow()
  })
  it('dbt: mengurai model dan memilah yang tanpa kontrak; gagal tanpa nama', () => {
    const m = parseDbtModels('models:\n  - {name: b, description: bb}\n  - {name: a}\n')
    expect(uncontracted(m, ['b']).map((x: { name: string }) => x.name)).toEqual(['a'])
    expect(() => parseDbtModels('models:\n  - {description: x}\n')).toThrow(/tanpa nama/)
    expect(() => parseDbtModels('x: 1')).toThrow(/tidak ada daftar models/)
  })
})
