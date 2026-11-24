import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { Flag } from './Flag'

afterEach(cleanup)

describe('Flag', () => {
  it('memuat gambar flagcdn dengan alt kosong', () => {
    const { container } = render(<Flag country="EIRE" />)
    const img = container.querySelector('img')!
    expect(img.getAttribute('src')).toBe('https://flagcdn.com/w40/ie.png')
    expect(img.getAttribute('alt')).toBe('')
  })
  it('tanpa kode ISO tidak merender apa pun', () => {
    const { container } = render(<Flag country="Unspecified" />)
    expect(container.firstChild).toBeNull()
  })
  it('menyembunyikan diri saat gambar gagal dimuat', () => {
    const { container } = render(<Flag country="Germany" />)
    fireEvent.error(container.querySelector('img')!)
    expect(container.querySelector('img')).toBeNull()
  })
})
