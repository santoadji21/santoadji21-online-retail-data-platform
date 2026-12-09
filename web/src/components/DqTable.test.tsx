import { cleanup, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { renderWithProviders } from '../test/helpers'
import { DqTable } from './DqTable'

afterEach(cleanup)

const cells = (name: string) => {
  const row = screen.getByText(name).closest('tr')!
  return within(row).getAllByRole('cell').map((c) => c.textContent)
}

describe('DqTable', () => {
  it('FAIL yang berbeda di desimal ke-3 tetap terlihat berbeda (tanpa pembulatan 2 desimal)', () => {
    renderWithProviders(
      <DqTable
        rows={[
          { runId: 'r', checkName: 'rev', status: 'FAIL', expected: '19287250.570000', actual: '19287250.568000' },
          { runId: 'r', checkName: 'same', status: 'PASS', expected: '17068582.720000', actual: '17068582.72' },
          { runId: 'r', checkName: 'int', status: 'FAIL', expected: '10608492', actual: '10608490.000' },
          { runId: 'r', checkName: 'long', status: 'FAIL', expected: '1.123456789', actual: '1.1234561' },
        ]}
      />,
    )
    const [, , e1, a1] = cells('rev')
    expect(e1).toBe('19.287.250,570')
    expect(a1).toBe('19.287.250,568')
    expect(e1).not.toBe(a1)
    expect(cells('same').slice(2)).toEqual(['17.068.582,72', '17.068.582,72'])
    expect(cells('int').slice(2)).toEqual(['10.608.492', '10.608.490'])
    expect(cells('long').slice(2)).toEqual(['1,123457', '1,123456']) // maksimum 6 desimal
  })
})
