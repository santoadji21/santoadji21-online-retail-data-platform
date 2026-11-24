import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ATLAS_FIXTURE } from '../test/atlasFixture'
import { buildHexCells, heatFraction } from './hex'

describe('heatFraction', () => {
  it('maks = 1, nol = 0, monoton, dalam 0..1', () => {
    expect(heatFraction('14500000', '14500000')).toBe(1)
    expect(heatFraction('0', '14500000')).toBe(0)
    const a = heatFraction('1000', '14500000')
    const b = heatFraction('100000', '14500000')
    expect(a).toBeGreaterThan(0)
    expect(b).toBeGreaterThan(a)
    expect(b).toBeLessThan(1)
  })
  it('skala log: 1% dari maks masih terlihat jauh di atas 1% linear', () => {
    expect(heatFraction('145000', '14500000')).toBeGreaterThan(0.5)
  })
  it('maks nol atau nilai tak valid -> 0', () => {
    expect(heatFraction('5', '0')).toBe(0)
    expect(heatFraction('abc', '10')).toBe(0)
  })
})

describe('buildHexCells', () => {
  it('sel hanya di dalam poligon, Antartika dibuang, deterministik', () => {
    const a = buildHexCells(ATLAS_FIXTURE)
    expect(a.cells.length).toBeGreaterThan(10)
    expect(new Set(a.cells.map((c) => c.country))).toEqual(new Set(['Ireland', 'Germany']))
    const ie = a.cells.filter((c) => c.country === 'Ireland')
    const de = a.cells.filter((c) => c.country === 'Germany')
    expect(Math.max(...ie.map((c) => c.x))).toBeLessThan(Math.min(...de.map((c) => c.x)))
    expect(buildHexCells(ATLAS_FIXTURE)).toBe(a) // memo
    const b = buildHexCells(JSON.parse(JSON.stringify(ATLAS_FIXTURE)))
    expect(b.cells).toEqual(a.cells)
  })
  it('topologi bukan objek -> galat yang jelas', () => {
    expect(() => buildHexCells(null)).toThrow(/TopoJSON/)
    expect(() => buildHexCells('x')).toThrow(/TopoJSON/)
  })
})

describe('buildHexCells pada atlas sungguhan', () => {
  const real = JSON.parse(readFileSync('node_modules/world-atlas/countries-110m.json', 'utf8'))
  let ms = 0
  const grid = (() => {
    const t0 = performance.now()
    const g = buildHexCells(real)
    ms = performance.now() - t0
    return g
  })()

  it('ribuan sel darat, Antartika dibuang, waktu wajar', () => {
    expect(grid.cells.length).toBeGreaterThan(1000)
    expect(grid.cells.some((c) => c.country === 'Antarctica')).toBe(false)
    expect(ms).toBeLessThan(5000)
  })
  it('setiap negara penting (juga yang kecil) punya >= 1 sel', () => {
    for (const n of ['United Kingdom', 'Ireland', 'Netherlands', 'Germany', 'France', 'Australia', 'Spain', 'Switzerland', 'Denmark', 'Belgium', 'Czechia', 'Fiji']) {
      expect(grid.byCountry.get(n)?.length ?? 0, n).toBeGreaterThanOrEqual(1)
    }
  })
  it('tidak ada sel yang dipakai dua negara', () => {
    const keys = grid.cells.map((c) => `${c.x.toFixed(3)},${c.y.toFixed(3)}`)
    expect(new Set(keys).size).toBe(keys.length)
  })
  it('deterministik pada atlas yang sama', () => {
    expect(buildHexCells(JSON.parse(JSON.stringify(real))).cells).toEqual(grid.cells)
  })
})
