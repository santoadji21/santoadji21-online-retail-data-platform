import { cleanup, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { renderWithLang, renderWithProviders } from '../test/helpers'
import { PartialNote } from './PartialNote'

afterEach(cleanup)

describe('PartialNote', () => {
  it('judul, penjelasan, daftar periode parsial dari data, dan catatan pembanding tahun lalu', () => {
    renderWithProviders(<PartialNote from="2009-12-01" to="2011-12-09" partialPeriods={['2009-W44', '2011-W45']} compareLastYear />)
    const note = screen.getByRole('note')
    expect(note).toHaveTextContent('Tentang periode parsial')
    expect(note).toHaveTextContent('belum seluruhnya tercakup oleh data (data 2009-12-01 s/d 2011-12-09)')
    expect(screen.getByTestId('partial-list')).toHaveTextContent('Pada tampilan ini: 2009-W44, 2011-W45')
    expect(note).toHaveTextContent('Pembanding tahun lalu bisa kosong')
    expect(note.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
  })
  it('tanpa periode parsial: pesan "tidak ada", dan catatan pembanding hilang saat bandingkan mati', () => {
    renderWithProviders(<PartialNote from="2009-12-01" to="2011-12-09" partialPeriods={[]} compareLastYear={false} />)
    expect(screen.getByTestId('partial-list')).toHaveTextContent('Tidak ada periode parsial pada tampilan ini.')
    expect(screen.getByRole('note')).not.toHaveTextContent('Pembanding tahun lalu')
  })
  it('daftar dipotong enam dengan "dan n lainnya"', () => {
    const many = Array.from({ length: 9 }, (_, i) => `2010-W${i + 1}`)
    renderWithProviders(<PartialNote from="a" to="b" partialPeriods={many} compareLastYear={false} />)
    expect(screen.getByTestId('partial-list')).toHaveTextContent('2010-W6 dan 3 lainnya')
    expect(screen.getByTestId('partial-list')).not.toHaveTextContent('2010-W7')
  })
  it('bahasa Inggris', () => {
    renderWithLang(<PartialNote from="2009-12-01" to="2011-12-09" partialPeriods={['2011-12']} compareLastYear />, 'en')
    expect(screen.getByRole('note')).toHaveTextContent('About partial periods')
    expect(screen.getByTestId('partial-list')).toHaveTextContent('In this view: 2011-12 (purple in the chart')
    expect(screen.getByRole('note')).toHaveTextContent('The last-year comparison can be empty')
  })
})
