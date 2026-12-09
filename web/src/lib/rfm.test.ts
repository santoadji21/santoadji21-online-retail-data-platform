import { describe, expect, it } from 'vitest'
import { RFM_SEGMENTS } from './rfm'

describe('RFM_SEGMENTS', () => {
  it('memetakan nama API ke token rfm.* dan label UI', () => {
    expect(RFM_SEGMENTS.map((s) => s.name)).toEqual(['Champions', 'Loyal Customers', 'New Customers', 'Needs Attention', 'At Risk', 'Lost'])
    expect(RFM_SEGMENTS.map((s) => s.onToken)).toEqual(['rfmOn.champions', 'rfmOn.loyal', 'rfmOn.new', 'rfmOn.attention', 'rfmOn.atRisk', 'rfmOn.lost'])
    expect(RFM_SEGMENTS.map((s) => s.token)).toEqual([
      'rfm.champions', 'rfm.loyal', 'rfm.new', 'rfm.attention', 'rfm.atRisk', 'rfm.lost',
    ])
    for (const s of RFM_SEGMENTS) expect(s.labelKey).toMatch(/^rfm\.seg\./)
    for (const s of RFM_SEGMENTS) expect(s).not.toHaveProperty('label')
  })
})

describe('segmentLabel', () => {
  it('memberi label id/en dan nama mentah untuk segmen tak dikenal', async () => {
    const { t } = await import('../i18n')
    const { segmentLabel } = await import('./rfm')
    expect(segmentLabel((k) => t('id', k), 'At Risk')).toBe('Berisiko')
    expect(segmentLabel((k) => t('en', k), 'At Risk')).toBe('At risk')
    expect(segmentLabel((k) => t('en', k), 'Loyal Customers')).toBe('Loyal customers')
    expect(segmentLabel((k) => t('en', k), 'Whatever')).toBe('Whatever')
  })
})
