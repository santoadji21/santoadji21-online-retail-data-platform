import { describe, expect, it } from 'vitest'
import { buildFilename } from './filename'

describe('buildFilename', () => {
  it('menyusun retail-<dataset>-<dari>_<sampai>.<ekstensi>', () => {
    expect(buildFilename('produk', '2011-01-01', '2011-11-30')).toBe('retail-produk-2011-01-01_2011-11-30')
  })
  it('membersihkan nama dataset: huruf kecil, hanya a-z 0-9 dan tanda hubung', () => {
    expect(buildFilename('Pelanggan Baru/Returning', '2010-01-01', '2010-12-31')).toBe('retail-pelanggan-baru-returning-2010-01-01_2010-12-31')
  })
  it('tanpa rentang tanggal: hanya dataset', () => {
    expect(buildFilename('pipeline-dq')).toBe('retail-pipeline-dq')
  })
})
