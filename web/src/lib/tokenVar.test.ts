import { describe, expect, it } from 'vitest'
import { system } from '../theme'
import { RFM_SEGMENTS } from './rfm'
import { HEX_COLOR_TOKENS } from '../components/overview/HexMap'
import { TREND_COLOR_TOKENS } from './chart'
import { chartColorVar } from './useChartColors'
import { colorVar } from './tokenVar'

describe('colorVar', () => {
  it('token camelCase di-kebab-case oleh tema', () => {
    expect(colorVar('rfm.atRisk')).toBe('var(--chakra-colors-rfm-at-risk)')
    expect(colorVar('bg.subtle')).toBe('var(--chakra-colors-bg-subtle)')
  })
  it('setiap token RFM_SEGMENTS menghasilkan variabel yang dideklarasikan CSS tema', () => {
    const emitted = JSON.stringify(system.getTokenCss())
    for (const s of RFM_SEGMENTS) {
      const name = /^var\((--[^)]+)\)$/.exec(colorVar(s.token))?.[1]
      expect(name, s.token).toBeTruthy()
      expect(emitted, s.token).toContain(`"${name}"`)
    }
    expect(emitted).not.toContain('--chakra-colors-rfm-atRisk')
  })
  it('token palet tren dan peta heksagon menghasilkan variabel yang benar-benar dipancarkan tema', () => {
    const emitted = JSON.stringify(system.getTokenCss())
    const tokens = [...Object.values(TREND_COLOR_TOKENS), ...Object.values(HEX_COLOR_TOKENS)]
    expect(tokens.length).toBeGreaterThan(5)
    for (const t of tokens) {
      const name = /^var\((--[^)]+)\)$/.exec(colorVar(t))?.[1]
      expect(name, t).toBeTruthy()
      expect(emitted, t).toContain(`"${name}"`)
      expect(chartColorVar(t), t).toBe(name)
    }
  })
})
