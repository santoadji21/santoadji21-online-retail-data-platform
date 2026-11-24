import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(__dirname, '..')
// Utang sementara: dipindahkan di Task 9, lalu konstanta ini dihapus.
const KNOWN_DEBT = ['src/lib/chart.ts']
const PATTERN = /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
}

describe('larangan literal warna', () => {
  it('tidak ada literal warna di web/src di luar src/theme', () => {
    const root = join(SRC, '..')
    const offenders: string[] = []
    for (const file of walk(SRC)) {
      const rel = relative(root, file)
      if (!/\.(ts|tsx|css)$/.test(rel)) continue
      if (rel.startsWith('src/theme/') || rel === 'src/gql/generated.ts') continue
      if (/\.test\.[tj]sx?$/.test(rel) || KNOWN_DEBT.includes(rel)) continue
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        if (PATTERN.test(line)) offenders.push(`${rel}:${i + 1}: ${line.trim()}`)
      })
    }
    expect(offenders, offenders.join('\n')).toEqual([])
  })
})
