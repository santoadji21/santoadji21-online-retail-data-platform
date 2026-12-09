import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { renderWithProviders } from '../test/helpers'
import { Flag } from './Flag'

afterEach(cleanup)

describe('Flag', () => {
  it('memuat gambar flagcdn dengan alt kosong', () => {
    const { container } = render(<Flag country="EIRE" />)
    const img = container.querySelector('img')!
    expect(img.getAttribute('src')).toBe('https://flagcdn.com/w40/ie.png')
    expect(img.getAttribute('alt')).toBe('')
  })
  it.each(['Unspecified', 'Channel Islands', 'West Indies', 'Atlantis'])('%s tanpa bendera tunggal: penanda globe netral berukuran sama', (name) => {
    const { container } = renderWithProviders(<Flag country={name} size={28} />)
    expect(container.querySelector('img')).toBeNull()
    const ph = container.querySelector('[data-flag="none"]') as HTMLElement
    expect(ph).not.toBeNull()
    expect(ph.getAttribute('aria-hidden')).toBe('true')
    expect(ph.style.width).toBe('28px')
    expect(ph.style.height).toBe('21px')
  })
  it.each([
    ['Korea', 'kr'],
    ['Nigeria', 'ng'],
    ['Thailand', 'th'],
    ['European Community', 'eu'],
  ])('%s memakai bendera %s', (name, iso) => {
    const { container } = render(<Flag country={name} />)
    expect(container.querySelector('img')!.getAttribute('src')).toBe(`https://flagcdn.com/w40/${iso}.png`)
  })
  it('saat gambar gagal dimuat diganti penanda globe', () => {
    const { container } = renderWithProviders(<Flag country="Germany" />)
    fireEvent.error(container.querySelector('img')!)
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('[data-flag="none"]')).not.toBeNull()
  })
})
