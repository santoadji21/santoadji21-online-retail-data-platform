import { cleanup, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { renderWithProviders } from '../../test/helpers'
import { DeltaPill } from './DeltaPill'

afterEach(cleanup)

describe('DeltaPill', () => {
  it('naik dan turun: glyph, nilai absolut, aria-label', () => {
    renderWithProviders(<DeltaPill value={5.5} />)
    const up = screen.getByLabelText('naik 5,5% dibanding tahun lalu')
    expect(up).toHaveTextContent('▲ 5,5%')
    expect(up).toHaveAttribute('data-delta', 'up')
    cleanup()
    renderWithProviders(<DeltaPill value={-3.2} />)
    const down = screen.getByLabelText('turun 3,2% dibanding tahun lalu')
    expect(down).toHaveTextContent('▼ 3,2%')
    expect(down).toHaveAttribute('data-delta', 'down')
  })
  it('glyph disembunyikan dari teknologi bantu', () => {
    const { container } = renderWithProviders(<DeltaPill value={5.5} />)
    expect(container.querySelector('[aria-hidden="true"]')?.textContent).toBe('▲')
  })
  it.each([0, 0.04, -0.04, -0])('%s dibulatkan ke 0,0 -> netral tanpa panah', (v) => {
    const { container } = renderWithProviders(<DeltaPill value={v} />)
    const el = screen.getByLabelText('tidak berubah dibanding tahun lalu')
    expect(el).toHaveAttribute('data-delta', 'flat')
    expect(el.textContent).toBe('0,0%')
    expect(container.textContent).not.toMatch(/▲|▼/)
  })
  it('0,05 dibulatkan ke 0,1 -> naik; -0,05 -> turun', () => {
    renderWithProviders(<DeltaPill value={0.05} />)
    expect(screen.getByLabelText('naik 0,1% dibanding tahun lalu')).toHaveTextContent('▲ 0,1%')
    cleanup()
    renderWithProviders(<DeltaPill value={-0.05} />)
    expect(screen.getByLabelText('turun 0,1% dibanding tahun lalu')).toHaveTextContent('▼ 0,1%')
  })
  it('null dan NaN -> "–" dengan label yang bisa diganti pemanggil', () => {
    renderWithProviders(<DeltaPill value={null} />)
    expect(screen.getByLabelText('tidak tersedia dibanding tahun lalu')).toHaveTextContent('–')
    cleanup()
    renderWithProviders(<DeltaPill value={Number.NaN} unavailableLabel="tidak ada pembanding" />)
    const el = screen.getByLabelText('tidak ada pembanding')
    expect(el).toHaveAttribute('data-delta', 'none')
    expect(el.textContent).toBe('–')
  })
  it('latar netral kontras dengan permukaan: default panel -> subtle, subtle -> panel', () => {
    const { container } = renderWithProviders(
      <>
        <DeltaPill value={null} />
        <DeltaPill value={0} surface="subtle" />
      </>,
    )
    const [a, b] = [...container.querySelectorAll('[data-delta]')] as HTMLElement[]
    expect(a.getAttribute('data-surface')).toBe('panel')
    expect(b.getAttribute('data-surface')).toBe('subtle')
    expect(getComputedStyle(a).backgroundColor).not.toBe(getComputedStyle(b).backgroundColor)
  })
})
