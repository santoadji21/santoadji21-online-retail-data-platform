import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useLangStore } from '../i18n'
import { formatCompactDecimal, formatDecimal, formatPercent } from './format'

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

describe('formatCompactDecimal', () => {
  it('jutaan: dua desimal koma', () => {
    expect(formatCompactDecimal('17068582.72', { prefix: '£' })).toBe('£17,07M')
  })
  it('ribuan: dibulatkan tanpa desimal', () => {
    expect(formatCompactDecimal('579465.01', { prefix: '£' })).toBe('£579K')
    expect(formatCompactDecimal('579500.00', { prefix: '£' })).toBe('£580K')
  })
  it('di bawah 1.000 mendelegasikan ke formatDecimal (2 desimal)', () => {
    expect(formatCompactDecimal('999.50', { prefix: '£' })).toBe('£999,50')
  })
  it('nol', () => {
    expect(formatCompactDecimal('0', { prefix: '£' })).toBe('£0,00')
  })
  it('negatif: minus sebelum awalan', () => {
    expect(formatCompactDecimal('-1234567.00', { prefix: '£' })).toBe('-£1,23M')
  })
  it('tanpa awalan', () => {
    expect(formatCompactDecimal('2500000')).toBe('2,50M')
  })
  it('pembulatan ribuan yang naik ke juta tetap benar dan tanpa float', () => {
    expect(formatCompactDecimal('999999.99', { prefix: '£' })).toBe('£1,00M')
    expect(formatCompactDecimal('12345678901234.56')).toBe('12.345.678,90M')
  })
  it('batas K ke M, K terendah, K negatif, dan pembulatan lintas 1.000', () => {
    expect(formatCompactDecimal('999500.00', { prefix: '£' })).toBe('£1,00M')
    expect(formatCompactDecimal('999499.99', { prefix: '£' })).toBe('£999K')
    expect(formatCompactDecimal('1000.00', { prefix: '£' })).toBe('£1K')
    expect(formatCompactDecimal('-579465.01', { prefix: '£' })).toBe('-£579K')
    expect(formatCompactDecimal('999.995', { prefix: '£' })).toBe('£1K')
  })
  it('input tak valid dikembalikan apa adanya', () => {
    expect(formatCompactDecimal('abc')).toBe('abc')
  })
})

describe('format bahasa en', () => {
  beforeEach(() => useLangStore.getState().setLang('en'))
  afterEach(() => useLangStore.getState().setLang('id'))

  it('formatDecimal: 1,234.56 tanpa kehilangan presisi', () => {
    expect(formatDecimal('1234.56')).toBe('1,234.56')
    expect(formatDecimal('17068582.72', { prefix: '£' })).toBe('£17,068,582.72')
    expect(formatDecimal('9007199254740993.01')).toBe('9,007,199,254,740,993.01')
    expect(formatDecimal('-1234567.5')).toBe('-1,234,567.50')
    expect(formatDecimal('1234.5', { decimals: 0 })).toBe('1,235')
  })
  it('formatPercent: 68.9%', () => {
    expect(formatPercent(68.9)).toBe('68.90%')
    expect(formatPercent(-0.001)).toBe('0.00%')
    expect(formatPercent(null)).toBe('not available')
  })
  it('formatCompactDecimal: £17.07M, £579K', () => {
    expect(formatCompactDecimal('17068582.72', { prefix: '£' })).toBe('£17.07M')
    expect(formatCompactDecimal('1234567.89')).toBe('1.23M')
    expect(formatCompactDecimal('579400.00', { prefix: '£' })).toBe('£579K')
    expect(formatCompactDecimal('1234.5')).toBe('1K')
    expect(formatCompactDecimal('999.5')).toBe('999.50')
  })
})
