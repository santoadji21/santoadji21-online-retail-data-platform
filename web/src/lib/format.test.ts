import { describe, expect, it } from 'vitest'
import { formatDecimal, formatPercent } from './format'

describe('formatDecimal', () => {
  it('memformat gaya Indonesia (id-ID)', () => {
    expect(formatDecimal('17068582.72')).toBe('17.068.582,72')
  })
  it('tidak kehilangan presisi pada angka besar', () => {
    expect(formatDecimal('99999999999.99')).toBe('99.999.999.999,99')
    expect(formatDecimal('9007199254740993.01')).toBe('9.007.199.254.740.993,01')
  })
  it('menangani angka negatif', () => {
    expect(formatDecimal('-1234567.5')).toBe('-1.234.567,50')
  })
  it('menangani desimal yang tidak ada', () => {
    expect(formatDecimal('1000')).toBe('1.000,00')
    expect(formatDecimal('0')).toBe('0,00')
  })
  it('memotong ke jumlah desimal dari opts tanpa float', () => {
    expect(formatDecimal('1234.5678', { decimals: 0 })).toBe('1.235')
    expect(formatDecimal('1234.5678', { decimals: 2 })).toBe('1.234,57')
    expect(formatDecimal('999.999', { decimals: 2 })).toBe('1.000,00')
  })
  it('mendukung awalan mata uang', () => {
    expect(formatDecimal('1500.5', { prefix: '£' })).toBe('£1.500,50')
    expect(formatDecimal('-1500.5', { prefix: '£' })).toBe('-£1.500,50')
  })
})

describe('formatDecimal edge cases', () => {
  it('nol dan nol negatif kecil tidak bertanda minus', () => {
    expect(formatDecimal('0.00')).toBe('0,00')
    expect(formatDecimal('-0.001')).toBe('0,00')
  })
  it('tanda plus dan pembulatan ke nol desimal', () => {
    expect(formatDecimal('+5')).toBe('5,00')
    expect(formatDecimal('0.5', { decimals: 0 })).toBe('1')
  })
  it('teks bukan angka dikembalikan apa adanya', () => {
    expect(formatDecimal('abc')).toBe('abc')
    expect(formatDecimal('')).toBe('')
    expect(formatDecimal('1e5')).toBe('1e5')
  })
})

describe('formatPercent', () => {
  it('nilai tidak hingga atau undefined menjadi "tidak tersedia"', () => {
    expect(formatPercent(NaN)).toBe('tidak tersedia')
    expect(formatPercent(Infinity)).toBe('tidak tersedia')
    expect(formatPercent(-Infinity)).toBe('tidak tersedia')
    expect(formatPercent(undefined as unknown as null)).toBe('tidak tersedia')
  })
  it('tidak menampilkan -0,00%', () => {
    expect(formatPercent(-0)).toBe('0,00%')
    expect(formatPercent(-0.001)).toBe('0,00%')
  })
  it('null menjadi "tidak tersedia"', () => {
    expect(formatPercent(null)).toBe('tidak tersedia')
  })
  it('memformat persen dengan koma desimal', () => {
    expect(formatPercent(12.345)).toBe('12,35%')
    expect(formatPercent(-3)).toBe('-3,00%')
  })
})
