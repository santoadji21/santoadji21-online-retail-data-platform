import { describe, expect, it } from 'vitest'
import { tokenizeJsonLine } from './highlight'

describe('tokenizeJsonLine', () => {
  it('kunci, titik dua, literal, dan koma', () => {
    const toks = tokenizeJsonLine('  "limit": 5,')
    expect(toks.filter((x) => x.kind !== 'plain').map((x) => [x.kind, x.text])).toEqual([['key', '"limit"'], ['punct', ':'], ['literal', '5'], ['punct', ',']])
  })
  it('nilai string dan boolean', () => {
    expect(tokenizeJsonLine('"a": "x",').map((x) => x.kind)).toContain('string')
    expect(tokenizeJsonLine('"b": true').some((x) => x.kind === 'literal' && x.text === 'true')).toBe(true)
  })
  it('string berisi titik dua dan kutip lolos tetap satu token', () => {
    const toks = tokenizeJsonLine('"u": "http://x:1/\\"y\\""')
    expect(toks.filter((x) => x.kind === 'string')).toHaveLength(1)
  })
  it('teks hasil tokenisasi tidak kehilangan karakter', () => {
    const line = '    "countries": ["Germany", "France"]'
    expect(tokenizeJsonLine(line).map((x) => x.text).join('')).toBe(line)
  })
})
