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

import { countryIso } from './countries'

describe('countryIso', () => {
  it('memetakan nama dataset ke kode ISO alfa-2 huruf kecil', () => {
    expect(countryIso('United Kingdom')).toBe('gb')
    expect(countryIso('EIRE')).toBe('ie')
    expect(countryIso('USA')).toBe('us')
    expect(countryIso('RSA')).toBe('za')
  })
  it('tanpa bendera -> null', () => {
    for (const n of ['Channel Islands', 'Unspecified', 'European Community', 'Atlantis']) expect(countryIso(n)).toBeNull()
  })
})
