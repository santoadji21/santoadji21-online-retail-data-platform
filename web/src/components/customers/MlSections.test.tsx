import { cleanup, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import churnSrc from './ChurnSection.tsx?raw'
import clustersSrc from './ClustersSection.tsx?raw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChurnOverview, CustomerClusters } from '../../gql/ml'
import { renderWithProviders } from '../../test/helpers'
import { ChurnSection } from './ChurnSection'
import { ClustersSection } from './ClustersSection'

const CL: CustomerClusters = {
  runId: 'r1', k: 2, silhouette: 0.4321, asOf: '2011-12-09',
  clusters: [
    { cluster: 0, label: 'high_value', customers: 1200, sharePct: 20.5, avgRecencyDays: 15.4, avgOrders: 12.34, avgRevenue: '9876.50', revenueSharePct: 64.2 },
    { cluster: 1, label: 'mystery', customers: 4652, sharePct: 79.5, avgRecencyDays: 200, avgOrders: 2, avgRevenue: '500.00', revenueSharePct: 35.8 },
  ],
}
const CH: ChurnOverview = {
  runId: 'r1', algorithm: 'gradient_boosting', asOf: '2011-12-09', horizonDays: 90, trainUntil: '2011-06-30', testFrom: '2011-07-01',
  trainRows: 12000, testRows: 3000, baseRate: 0.35, auc: 0.8123, precision: 0.61, recall: 0.72, threshold: 0.5, scoredCustomers: 5000,
  bands: [{ band: 'LOW', customers: 3000, avgProbability: 0.1 }, { band: 'MEDIUM', customers: 1500, avgProbability: 0.4 }, { band: 'HIGH', customers: 500, avgProbability: 0.8 }],
}
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const wrap = (ui: React.ReactNode, lang: 'id' | 'en' = 'id') => renderWithProviders(<MemoryRouter>{ui}</MemoryRouter>, lang)

describe('ClustersSection', () => {
  it('menampilkan klaster dari API (id), kunci tak dikenal apa adanya', () => {
    wrap(<ClustersSection data={CL} />)
    expect(screen.getByText('Nilai tinggi')).toBeInTheDocument()
    expect(screen.getByText('mystery')).toBeInTheDocument()
    expect(screen.getByTestId('cluster-high_value')).toHaveTextContent('1.200 pelanggan')
    expect(screen.getByTestId('cluster-high_value')).toHaveTextContent('£9.877')
    expect(screen.getByTestId('clusters-silhouette')).toHaveTextContent('0,43')
  })
  it('keadaan kosong (null) bukan galat', () => {
    wrap(<ClustersSection data={null} />)
    expect(screen.getByTestId('clusters-empty')).toHaveTextContent('Belum ada model klaster. Jalankan pipeline.')
  })
  it('bahasa Inggris', () => {
    wrap(<ClustersSection data={CL} />, 'en')
    expect(screen.getByText('High value')).toBeInTheDocument()
    expect(screen.getByTestId('cluster-high_value')).toHaveTextContent('1,200 customers')
  })
})

describe('ChurnSection', () => {
  it('definisi, pita, metrik, dan keterbatasan (id)', () => {
    wrap(<ChurnSection data={CH} />)
    expect(screen.getByTestId('churn-definition')).toHaveTextContent('90 hari')
    expect(screen.getByTestId('churn-definition')).toHaveTextContent('2011-06-30')
    expect(screen.getByTestId('band-HIGH')).toHaveTextContent('500')
    expect(screen.getByTestId('band-HIGH')).toHaveTextContent('10,0%')
    expect(screen.getByTestId('band-HIGH')).toHaveTextContent('80,0%')
    expect(screen.getByTestId('metric-auc')).toHaveTextContent('0,812')
    expect(screen.getByTestId('metric-baseRate')).toHaveTextContent('35,0%')
    expect(screen.getByTestId('metric-baseRate')).toHaveTextContent('pembanding presisi')
    expect(screen.getByTestId('churn-limits')).toHaveTextContent('Customer ID')
  })
  it('keadaan kosong (null)', () => {
    wrap(<ChurnSection data={null} />)
    expect(screen.getByTestId('churn-empty')).toHaveTextContent('Belum ada model churn. Jalankan pipeline.')
  })
  it('bahasa Inggris', () => {
    wrap(<ChurnSection data={CH} />, 'en')
    expect(screen.getByTestId('band-LOW')).toHaveTextContent('Low risk')
    expect(screen.getByTestId('metric-auc')).toHaveTextContent('0.812')
  })
})

describe('tanpa warna literal', () => {
  it.each([['ClustersSection', clustersSrc], ['ChurnSection', churnSrc]])('%s', (_n, src) => {
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/)
  })
})
