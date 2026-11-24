import { cleanup, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { KPIS, renderWithProviders } from '../test/helpers'
import { KpiCards } from './KpiCards'
import { PartialBadge } from './PartialBadge'

afterEach(cleanup)

describe('KpiCards', () => {
  it('revenue diformat dari string tanpa dihitung ulang; AOV null = tidak tersedia', () => {
    renderWithProviders(<KpiCards kpis={KPIS} />)
    expect(screen.getByText('£17.068.582,72')).toBeInTheDocument()
    expect(screen.getByText('36.969')).toBeInTheDocument()
    expect(screen.getByText('5.942')).toBeInTheDocument()
    expect(screen.getByText('tidak tersedia')).toBeInTheDocument()
    expect(screen.getByText(/2009-12-01/)).toBeInTheDocument()
  })
  it('AOV terisi diformat', () => {
    renderWithProviders(<KpiCards kpis={{ ...KPIS, avgOrderValue: '461.7' }} />)
    expect(screen.getByText('£461,70')).toBeInTheDocument()
  })
  it('PartialBadge tampil bila isPartial, tidak bila penuh', () => {
    const { unmount } = renderWithProviders(<KpiCards kpis={KPIS} />)
    expect(screen.getByText('Periode parsial')).toBeInTheDocument()
    unmount()
    renderWithProviders(<KpiCards kpis={{ ...KPIS, isPartial: false }} />)
    expect(screen.queryByText('Periode parsial')).not.toBeInTheDocument()
  })
  it('PartialBadge berdiri sendiri', () => {
    renderWithProviders(<PartialBadge />)
    expect(screen.getByText('Periode parsial')).toBeInTheDocument()
  })
})
