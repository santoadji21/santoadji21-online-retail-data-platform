import { describe, expect, it } from 'vitest'
import { RFM_SEGMENTS } from './rfm'

describe('RFM_SEGMENTS', () => {
  it('memetakan nama API ke token rfm.* dan label UI', () => {
    expect(RFM_SEGMENTS.map((s) => s.name)).toEqual(['Champions', 'Loyal Customers', 'New Customers', 'Needs Attention', 'At Risk', 'Lost'])
    expect(RFM_SEGMENTS.map((s) => s.token)).toEqual([
      'rfm.champions', 'rfm.loyal', 'rfm.new', 'rfm.attention', 'rfm.atRisk', 'rfm.lost',
    ])
    for (const s of RFM_SEGMENTS) expect(s.label.length).toBeGreaterThan(0)
  })
})
