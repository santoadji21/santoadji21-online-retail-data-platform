import { describe, expect, it } from 'vitest'
import { system } from '../theme'
import { RFM_SEGMENTS } from './rfm'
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
})
