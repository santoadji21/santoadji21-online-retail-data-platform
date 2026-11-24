import { afterEach, describe, expect, it } from 'vitest'
import { useLangStore } from '../i18n'
import { centsToDecimal, pct1, toCents } from './money'

describe('money', () => {
  afterEach(() => useLangStore.getState().setLang('id'))
  it('pct1 en: 12.3%', () => {
    useLangStore.getState().setLang('en')
    expect(pct1(12.34)).toBe('12.3%')
  })
  it('pct1: persen gaya Indonesia, satu desimal', () => {
    expect(pct1(12.34)).toBe('12,3%')
    expect(pct1(0)).toBe('0,0%')
  })
  it('toCents: string Decimal -> sen BigInt', () => {
    expect(toCents('12.345')).toBe(1234n)
    expect(toCents('-0.5')).toBe(-50n)
    expect(toCents('x')).toBe(0n)
  })
  it('centsToDecimal: dua desimal, benar untuk negatif', () => {
    expect(centsToDecimal(0n)).toBe('0.00')
    expect(centsToDecimal(5n)).toBe('0.05')
    expect(centsToDecimal(-5n)).toBe('-0.05')
    expect(centsToDecimal(-1230n)).toBe('-12.30')
    expect(centsToDecimal(1234567n)).toBe('12345.67')
  })
})
