import { describe, expect, it } from 'vitest'
import { resolveApiUrl } from './client'

describe('resolveApiUrl', () => {
  it('memakai default lokal bila VITE_API_URL kosong', () => {
    expect(resolveApiUrl(undefined, 'http://localhost:25173')).toBe('http://127.0.0.1:28090/query')
  })
  it('membiarkan URL absolut apa adanya', () => {
    expect(resolveApiUrl('https://api.example.com/query', 'https://retail.example.com')).toBe('https://api.example.com/query')
  })
  it('menyelesaikan path relatif terhadap origin halaman (make web-tunnel)', () => {
    expect(resolveApiUrl('/query', 'https://retail.catetin.ai')).toBe('https://retail.catetin.ai/query')
  })
  it('hasilnya bisa dibaca new URL() tanpa basis, seperti graphql-request', () => {
    expect(() => new URL(resolveApiUrl('/query', 'https://retail.catetin.ai'))).not.toThrow()
  })
})
