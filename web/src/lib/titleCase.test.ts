import { describe, expect, it } from 'vitest'
import { titleCase } from './titleCase'

describe('titleCase', () => {
  it('kapital awal kata, sisanya huruf kecil', () => {
    expect(titleCase('WHITE HANGING HEART T-LIGHT HOLDER')).toBe('White Hanging Heart T-Light Holder')
  })
  it("meniru prototipe: huruf setelah apostrof ikut kapital (50'S tetap 50'S)", () => {
    expect(titleCase("PAPER CHAIN KIT 50'S CHRISTMAS")).toBe("Paper Chain Kit 50'S Christmas")
  })
  it('string kosong dan karakter aneh tidak error', () => {
    expect(titleCase('')).toBe('')
    expect(titleCase('<B>X</B> &')).toBe('<b>x</b> &')
  })
})
