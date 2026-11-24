import { describe, expect, it } from 'vitest'
import { RFM_SEGMENTS } from '../lib/rfm'
import { semanticColors } from './tokens'

type Mode = 'base' | '_dark'
const MODES: Mode[] = ['base', '_dark']

function hex(path: string, mode: Mode): string {
  let cur: unknown = semanticColors
  for (const part of path.split('.')) cur = (cur as Record<string, unknown>)?.[part]
  const v = (cur as { value?: Record<string, string> })?.value?.[mode]
  if (!v || !/^#[0-9a-f]{6}$/i.test(v)) throw new Error(`token ${path} (${mode}) bukan hex 6 digit: ${v}`)
  return v
}

function luminance(h: string): number {
  const ch = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]
}

/** Rasio kontras WCAG 2.x (luminans relatif sRGB). */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

describe('kontras WCAG AA (>= 4.5:1)', () => {
  it('helper: hitam/putih = 21, sama = 1', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrast('#336699', '#336699')).toBeCloseTo(1, 5)
  })

  for (const mode of MODES) {
    const name = mode === 'base' ? 'terang' : 'gelap'
    for (const s of RFM_SEGMENTS) {
      it(`${s.token} vs ${s.onToken} (${name})`, () => {
        expect(contrast(hex(s.token, mode), hex(s.onToken, mode))).toBeGreaterThanOrEqual(4.5)
      })
    }
    it(`accent.contrast di atas accent.solid (${name})`, () => {
      expect(contrast(hex('accent.contrast', mode), hex('accent.solid', mode))).toBeGreaterThanOrEqual(4.5)
    })
    it(`fg.default di atas bg.panel (${name})`, () => {
      expect(contrast(hex('fg.default', mode), hex('bg.panel', mode))).toBeGreaterThanOrEqual(4.5)
    })
    it(`avglineText di atas bg.panel (${name})`, () => {
      expect(contrast(hex('avglineText', mode), hex('bg.panel', mode))).toBeGreaterThanOrEqual(4.5)
    })
  }
})
