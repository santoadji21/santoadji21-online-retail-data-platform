import { describe, expect, it } from 'vitest'
import { system } from './index'
import { semanticColors } from './tokens'

type Leaf = { value: { base: string; _dark: string } }

function leaf(path: string): Leaf {
  let cur: unknown = semanticColors
  for (const part of path.split('.')) cur = (cur as Record<string, unknown>)?.[part]
  return cur as Leaf
}

const PATHS = [
  'bg.canvas', 'bg.panel', 'bg.subtle', 'fg.default', 'fg.muted', 'border.subtle',
  'accent.solid', 'accent.subtle', 'accent.fg', 'accent.contrast',
  'delta.up.fg', 'delta.up.bg', 'delta.down.fg', 'delta.down.bg',
  'partial.fill', 'partial.stroke', 'avgline', 'avglineText', 'heat.low', 'heat.high', 'map.land',
  'rfm.champions', 'rfm.loyal', 'rfm.new', 'rfm.attention', 'rfm.atRisk', 'rfm.lost',
  ...['champions', 'loyal', 'new', 'attention', 'atRisk', 'lost'].map((n) => `rfmOn.${n}`),
  'ly.from', 'ly.to', 'bar.from', 'bar.to', 'bar.track',
  ...['gold', 'silver', 'bronze'].flatMap((m) => ['from', 'to', 'icon', 'number'].map((k) => `podium.${m}.${k}`)),
  'podium.gold.shadow',
  ...[1, 2, 3, 4].flatMap((n) => [`kpi.icon.${n}.from`, `kpi.icon.${n}.to`]),
]

describe('tema', () => {
  it.each(PATHS)('token semantik %s punya nilai terang dan gelap', (path) => {
    const t = leaf(path)
    expect(t?.value?.base, path).toBeTruthy()
    expect(t?.value?._dark, path).toBeTruthy()
  })

  it('nilai gelap berbeda dari terang untuk token permukaan dan teks', () => {
    for (const p of ['bg.canvas', 'bg.panel', 'bg.subtle', 'fg.default', 'fg.muted', 'border.subtle']) {
      expect(leaf(p).value._dark, p).not.toBe(leaf(p).value.base)
    }
  })

  it('enam token rfm berbeda satu sama lain', () => {
    const names = ['champions', 'loyal', 'new', 'attention', 'atRisk', 'lost']
    const vals = names.map((n) => leaf(`rfm.${n}`).value.base)
    expect(new Set(vals).size).toBe(6)
  })

  it('sistem mengenali token, radius, bayangan, dan font', () => {
    expect(system.token('colors.accent.solid')).toBeTruthy()
    expect(system.token('colors.rfm.atRisk')).toBeTruthy()
    expect(system.token('radii.card')).toBeTruthy()
    expect(system.token('radii.chip')).toBeTruthy()
    expect(system.token('radii.pill')).toBeTruthy()
    expect(system.token('shadows.card')).toBeTruthy()
    expect(system.token('shadows.pop')).toBeTruthy()
    expect(String(system.token('fonts.body'))).toContain('Instrument Sans')
  })
})
