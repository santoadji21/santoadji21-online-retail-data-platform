import { describe, expect, it } from 'vitest'
import { addCountries } from './countries'

describe('addCountries', () => {
  it('trim, pisah koma, dedupe tanpa peduli huruf, abaikan kosong', () => {
    expect(addCountries(['France'], ' Germany , france,, EIRE ')).toEqual(['France', 'Germany', 'EIRE'])
  })
  it('menolak nama lebih dari 60 karakter', () => {
    expect(addCountries([], 'x'.repeat(61))).toEqual([])
    expect(addCountries([], 'x'.repeat(60))).toHaveLength(1)
  })
})
