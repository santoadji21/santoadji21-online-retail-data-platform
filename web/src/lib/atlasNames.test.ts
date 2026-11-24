import { describe, expect, it } from 'vitest'
import { atlasName } from './atlasNames'

describe('atlasName', () => {
  it('memetakan alias dataset ke nama atlas', () => {
    expect(atlasName('EIRE')).toBe('Ireland')
    expect(atlasName('USA')).toBe('United States of America')
    expect(atlasName('RSA')).toBe('South Africa')
  })
  it('negara tanpa poligon -> null', () => {
    for (const n of ['Channel Islands', 'Unspecified', 'European Community']) expect(atlasName(n)).toBeNull()
  })
  it('Czech Republic -> Czechia; negara kecil di luar atlas 110m -> null', () => {
    expect(atlasName('Czech Republic')).toBe('Czechia')
    for (const n of ['Hong Kong', 'Singapore', 'Malta', 'Bahrain']) expect(atlasName(n)).toBeNull()
  })
  it('nama lain diteruskan', () => {
    expect(atlasName('Germany')).toBe('Germany')
    expect(atlasName('United Kingdom')).toBe('United Kingdom')
  })
})
