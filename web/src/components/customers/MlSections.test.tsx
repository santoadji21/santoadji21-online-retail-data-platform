import { cleanup, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import churnSrc from './ChurnSection.tsx?raw'
import clustersSrc from './ClustersSection.tsx?raw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChurnOverview, CustomerClusters } from '../../gql/ml'
import { renderWithProviders } from '../../test/helpers'
import { ChurnSection } from './ChurnSection'
import { ClustersSection } from './ClustersSection'

vi.mock('../TrendChartCanvas', () => ({
  default: ({ option, ariaLabel }: { option: { series: { id: string }[] }; ariaLabel: string }) => (
    <div data-testid="chart" aria-label={ariaLabel}>seri:{option.series.map((s) => s.id).join(',')}</div>
  ),
}))

const CL: CustomerClusters = {
  runId: 'r1', k: 2, silhouette: 0.4321, asOf: '2011-12-09',
  clusters: [
    { cluster: 0, label: 'high_value', customers: 1200, sharePct: 20.5, avgRecencyDays: 15.4, avgOrders: 12.34, avgRevenue: '9876.50', revenueSharePct: 64.2 },
    { cluster: 1, label: 'mystery', customers: 4652, sharePct: 79.5, avgRecencyDays: 200, avgOrders: 2, avgRevenue: '500.00', revenueSharePct: 35.8 },
  ],
  silhouetteByK: [],
}
const CH: ChurnOverview = {
  runId: 'r1', algorithm: 'gradient_boosting', asOf: '2011-12-09', horizonDays: 90, trainUntil: '2011-06-30', testFrom: '2011-07-01',
  trainRows: 12000, testRows: 3000, baseRate: 0.35, auc: 0.8123, precision: 0.61, recall: 0.72, threshold: 0.5, scoredCustomers: 5000,
  bands: [{ band: 'LOW', customers: 3000, avgProbability: 0.1 }, { band: 'MEDIUM', customers: 1500, avgProbability: 0.4 }, { band: 'HIGH', customers: 500, avgProbability: 0.8 }],
  roc: [], confusion: null, calibration: [], featureWeights: [],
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


// Grafik bukti model (PLAN 14.5).
const EV: ChurnOverview = {
  ...CH,
  roc: [{ fpr: 0, tpr: 0 }, { fpr: 0.5, tpr: 0.8 }, { fpr: 1, tpr: 1 }],
  confusion: { truePositive: 1800, falsePositive: 550, trueNegative: 600, falseNegative: 50 },
  calibration: [{ lower: 0.7, upper: 0.8, predicted: 0.75, actual: 0.72, count: 400 }],
  featureWeights: [{ feature: 'recency_days', weight: 1.2 }, { feature: 'orders_90d', weight: -0.7 }],
}

describe('Bukti model churn', () => {
  it('run lama tanpa bukti: pesan jelas, tanpa grafik', () => {
    wrap(<ChurnSection data={CH} />)
    expect(screen.getByTestId('churn-evidence-empty')).toHaveTextContent('Jalankan pipeline')
    expect(screen.queryByTestId('ev-roc')).toBeNull()
  })
  it('ROC, matriks kebingungan, kalibrasi, dan bobot tampil', async () => {
    wrap(<ChurnSection data={EV} />)
    expect(await screen.findByLabelText('Kurva ROC model churn pada data uji')).toHaveTextContent('seri:roc,random')
    expect(await screen.findByLabelText('Grafik kalibrasi model churn')).toHaveTextContent('seri:model,ideal')
    expect(await screen.findByLabelText('Bobot fitur model churn')).toHaveTextContent('seri:weights')
    expect(screen.getByTestId('cm-tp')).toHaveTextContent('1.800')
    expect(screen.getByTestId('cm-fn')).toHaveTextContent('50')
    expect(screen.getByTestId('cm-fp')).toHaveTextContent('550')
    expect(screen.getByTestId('cm-tn')).toHaveTextContent('600')
    expect(screen.getByTestId('ev-confusion')).toHaveTextContent('ambang 0,50')
  })
  it('bahasa Inggris', async () => {
    wrap(<ChurnSection data={EV} />, 'en')
    expect(await screen.findByLabelText('ROC curve of the churn model on test data')).toBeInTheDocument()
    expect(screen.getByTestId('ev-confusion')).toHaveTextContent('Correctly caught (TP)')
  })
})

describe('Bukti model klaster', () => {
  it('silhouette per k dan porsi pelanggan vs revenue', async () => {
    wrap(<ClustersSection data={{ ...CL, silhouetteByK: [{ k: 2, silhouette: 0.43 }, { k: 3, silhouette: 0.38 }] }} />)
    expect(await screen.findByLabelText('Silhouette per jumlah klaster')).toHaveTextContent('seri:silhouette')
    expect(await screen.findByLabelText('Porsi pelanggan dan revenue per klaster')).toHaveTextContent('seri:customers,revenue')
    expect(screen.getByTestId('ev-silhouette')).toHaveTextContent('Kenapa 2 klaster')
  })
  it('run lama tanpa silhouetteByK: porsi tetap tampil, silhouette diberi pesan', async () => {
    wrap(<ClustersSection data={CL} />)
    expect(screen.getByTestId('cluster-evidence-empty')).toBeInTheDocument()
    expect(await screen.findByLabelText('Porsi pelanggan dan revenue per klaster')).toBeInTheDocument()
  })
})
