import { cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { renderWithProviders } from '../../test/helpers'
import { CountryList } from './CountryList'
import type { CountryRow } from './overviewTypes'

afterEach(cleanup)

const row = (country: string, over: Partial<CountryRow> = {}): CountryRow => ({
  country, revenue: '579000.00', orders: 10, customers: 5, sharePct: 12.34, yoyPct: 5.5, ...over,
})

describe('CountryList', () => {
  it('daftar kosong -> keadaan kosong, bukan error', () => {
    const { container } = renderWithProviders(<CountryList rows={[]} selected={[]} />)
    expect(container.textContent).toContain('Belum ada data negara')
  })
  it('hanya delapan baris pertama, tanpa mengurutkan ulang', () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(`N${i}`, { revenue: String(i) + '.00' }))
    const { container } = renderWithProviders(<CountryList rows={rows} selected={[]} />)
    const names = [...container.querySelectorAll('[data-country]')].map((e) => e.getAttribute('data-country'))
    expect(names).toEqual(['N0', 'N1', 'N2', 'N3', 'N4', 'N5', 'N6', 'N7'])
  })
  it('negara terpilih di luar delapan teratas tetap tampil (ditambahkan di akhir) dan tidak diredupkan', () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(`N${i}`))
    const { container } = renderWithProviders(<CountryList rows={rows} selected={['n9']} />)
    const els = [...container.querySelectorAll<HTMLElement>('[data-country]')]
    expect(els.map((e) => e.getAttribute('data-country'))).toEqual(['N0', 'N1', 'N2', 'N3', 'N4', 'N5', 'N6', 'N7', 'N9'])
    const sel = els[8]
    expect(sel.getAttribute('data-selected')).toBe('true')
    expect(sel.style.opacity).toBe('1')
    expect(els[0].style.opacity).toBe('0.35')
  })
  it('porsi, revenue ringkas, dan delta', () => {
    const { container } = renderWithProviders(<CountryList rows={[row('France')]} selected={[]} />)
    expect(container.textContent).toContain('Porsi : 12,3%')
    expect(container.textContent).toContain('£579K')
    expect(container.querySelector('[data-delta="up"]')?.textContent).toContain('5,5%')
  })
  it('delta turun memakai ▼ dan nilai absolut', () => {
    const { container } = renderWithProviders(<CountryList rows={[row('France', { yoyPct: -3.2 })]} selected={[]} />)
    const d = container.querySelector('[data-delta="down"]')
    expect(d?.textContent).toContain('▼')
    expect(d?.textContent).toContain('3,2%')
  })
  it('yoyPct null -> "–" netral, bukan 0% atau NaN', () => {
    const { container } = renderWithProviders(<CountryList rows={[row('France', { yoyPct: null })]} selected={[]} />)
    const d = container.querySelector('[data-delta="none"]')
    expect(d?.textContent).toBe('–')
    expect(container.textContent).not.toMatch(/NaN|0,0%/)
  })
  it('nama 80 karakter: satu baris dengan elipsis dan title penuh', () => {
    const long = 'A'.repeat(80)
    const { container } = renderWithProviders(<CountryList rows={[row(long)]} selected={[]} />)
    const el = container.querySelector(`[title="${long}"]`) as HTMLElement
    expect(el).toBeTruthy()
    expect(getComputedStyle(el).textOverflow).toBe('ellipsis')
    expect(getComputedStyle(el).whiteSpace).toBe('nowrap')
  })
  it('karakter aneh dirender sebagai teks, bukan HTML', () => {
    const { container } = renderWithProviders(<CountryList rows={[row('<img src=x onerror=1>')]} selected={[]} />)
    expect(container.querySelector('img[src="x"]')).toBeNull()
    expect(container.textContent).toContain('<img src=x onerror=1>')
  })
  it('negara terpilih tidak meredup; lainnya meredup hanya bila ada pilihan', () => {
    const rows = [row('France'), row('Germany')]
    const a = renderWithProviders(<CountryList rows={rows} selected={['France']} />)
    expect((a.container.querySelector('[data-country="France"]') as HTMLElement).style.opacity).toBe('1')
    expect((a.container.querySelector('[data-country="Germany"]') as HTMLElement).style.opacity).toBe('0.35')
    cleanup()
    const b = renderWithProviders(<CountryList rows={rows} selected={[]} />)
    expect((b.container.querySelector('[data-country="Germany"]') as HTMLElement).style.opacity).toBe('1')
  })
  it('delta punya teks alternatif; 0 setelah pembulatan netral', () => {
    const { container } = renderWithProviders(
      <CountryList rows={[row('France'), row('Germany', { yoyPct: -3.2 }), row('Spain', { yoyPct: null }), row('Italy', { yoyPct: -0.04 })]} selected={[]} />,
    )
    expect(container.querySelector('[aria-label="naik 5,5% dibanding tahun lalu"]')).toBeTruthy()
    expect(container.querySelector('[aria-label="turun 3,2% dibanding tahun lalu"]')).toBeTruthy()
    expect(container.querySelector('[aria-label="tidak ada pembanding"]')).toBeTruthy()
    const flat = container.querySelector('[data-country="Italy"] [data-delta="flat"]')
    expect(flat?.textContent).toBe('0,0%')
    expect(flat?.getAttribute('aria-label')).toBe('tidak berubah dibanding tahun lalu')
  })
  it('baris terpilih ditandai lewat data-selected dan aria-current, tanpa border aksen', () => {
    const rows = [row('France'), row('Germany')]
    const { container } = renderWithProviders(<CountryList rows={rows} selected={['France']} />)
    const fr = container.querySelector('[data-country="France"]') as HTMLElement
    const de = container.querySelector('[data-country="Germany"]') as HTMLElement
    expect(fr.getAttribute('data-selected')).toBe('true')
    expect(fr.getAttribute('aria-current')).toBe('true')
    expect(de.getAttribute('data-selected')).toBe('false')
    expect(de.hasAttribute('aria-current')).toBe(false)
    expect(getComputedStyle(fr).borderLeftWidth).not.toBe('4px')
    expect(getComputedStyle(fr).borderLeftWidth).toBe(getComputedStyle(de).borderLeftWidth)
  })
  it('tanpa pilihan: tidak ada baris yang ditandai terpilih', () => {
    const { container } = renderWithProviders(<CountryList rows={[row('France')]} selected={[]} />)
    const fr = container.querySelector('[data-country="France"]') as HTMLElement
    expect(fr.getAttribute('data-selected')).toBe('false')
    expect(fr.hasAttribute('aria-current')).toBe(false)
  })
  it.each([['france'], ['FRANCE']])('pilihan %s cocok dengan baris France tanpa peka huruf', (sel) => {
    const { container } = renderWithProviders(<CountryList rows={[row('France'), row('Germany')]} selected={[sel]} />)
    const fr = container.querySelector('[data-country="France"]') as HTMLElement
    const de = container.querySelector('[data-country="Germany"]') as HTMLElement
    expect(fr.getAttribute('data-selected')).toBe('true')
    expect(fr.getAttribute('aria-current')).toBe('true')
    expect(fr.style.opacity).toBe('1')
    expect(de.getAttribute('data-selected')).toBe('false')
    expect(de.style.opacity).toBe('0.35')
  })
  it('pil netral di baris bg.subtle memakai latar bg.panel agar kontras', () => {
    const { container } = renderWithProviders(<CountryList rows={[row('France', { yoyPct: null })]} selected={[]} />)
    const d = container.querySelector('[data-delta="none"]') as HTMLElement
    expect(d.getAttribute('data-surface')).toBe('subtle')
  })
  it('daftar dan baris tumbuh mengisi kartu agar tinggi sejajar dengan kartu produk', () => {
    const { container, getByTestId } = renderWithProviders(<CountryList rows={[row('France'), row('Germany')]} selected={[]} />)
    expect(getComputedStyle(getByTestId('country-list')).flexGrow).toBe('1')
    expect(getComputedStyle(container.querySelector('[data-country="France"]') as HTMLElement).flexGrow).toBe('1')
  })
})
