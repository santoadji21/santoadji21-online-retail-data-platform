import { describe, expect, it } from 'vitest'
import { pct1, toCents } from './money'

describe('money', () => {
  it('pct1: persen gaya Indonesia, satu desimal', () => {
    expect(pct1(12.34)).toBe('12,3%')
    expect(pct1(0)).toBe('0,0%')
  })
  it('toCents: string Decimal -> sen BigInt', () => {
    expect(toCents('12.345')).toBe(1234n)
    expect(toCents('-0.5')).toBe(-50n)
    expect(toCents('x')).toBe(0n)
  })
})
