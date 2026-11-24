import { cleanup, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { renderWithProviders } from '../test/helpers'

afterEach(cleanup)

describe('kursor kontrol yang bisa diklik', () => {
  it('button biasa, role=button, role=switch, checkbox, dan summary memakai pointer; yang nonaktif not-allowed', () => {
    renderWithProviders(
      <div>
        <button type="button">aktif</button>
        <button type="button" disabled>mati</button>
        <div role="button" tabIndex={0}>peran</div>
        <div role="switch" aria-checked="false" tabIndex={0}>sakelar</div>
        <input type="checkbox" aria-label="centang" />
        <details><summary>ringkas</summary>isi</details>
      </div>,
    )
    const cur = (el: HTMLElement) => getComputedStyle(el).cursor
    expect(cur(screen.getByRole('button', { name: 'aktif' }))).toBe('pointer')
    expect(cur(screen.getByRole('button', { name: 'mati' }))).toBe('not-allowed')
    expect(cur(screen.getByText('peran'))).toBe('pointer')
    expect(cur(screen.getByRole('switch'))).toBe('pointer')
    expect(cur(screen.getByRole('checkbox', { name: 'centang' }))).toBe('pointer')
    expect(cur(screen.getByText('ringkas'))).toBe('pointer')
  })
})
