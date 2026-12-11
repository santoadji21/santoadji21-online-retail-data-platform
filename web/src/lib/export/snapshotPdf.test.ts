// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// PNG 1x1 valid
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

const snapdom = vi.fn()
vi.mock('@zumer/snapdom', () => ({ snapdom: (...a: unknown[]) => snapdom(...a) }))

function fakeCapture(w: number, h: number) {
  snapdom.mockResolvedValue({ toCanvas: async () => ({ width: w, height: h }) })
}

async function pdfText(blob: Blob) {
  return new TextDecoder('latin1').decode(await blob.arrayBuffer())
}
const pageCount = (s: string) => (s.match(/\/Type\s*\/Page\b(?!s)/g) ?? []).length

beforeEach(() => {
  snapdom.mockReset()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(PNG)
})
afterEach(() => vi.restoreAllMocks())

const opts = {
  title: 'Analytics',
  meta: [{ label: 'Mata uang', value: 'GBP' }],
  lang: 'id' as const,
  labels: { page: (n: number, t: number) => `Halaman ${n} dari ${t}` },
  compress: false,
}

describe('snapshotPdfBlob', () => {
  it('menghasilkan PDF (%PDF) dan memuat snapdom dengan skala', async () => {
    const { snapshotPdfBlob } = await import('./snapshotPdf')
    fakeCapture(1000, 400)
    const blob = await snapshotPdfBlob(document.createElement('div'), { ...opts, scale: 3 })
    const s = await pdfText(blob)
    expect(s.startsWith('%PDF')).toBe(true)
    expect(snapdom).toHaveBeenCalledWith(expect.any(HTMLElement), { scale: 3 })
    expect(s).toContain('Analytics')
    expect(s).toContain('GBP')
    expect(s).toContain('Halaman 1 dari 1')
    expect(pageCount(s)).toBe(1)
  })

  it('memecah gambar tinggi menjadi beberapa halaman', async () => {
    const { snapshotPdfBlob } = await import('./snapshotPdf')
    fakeCapture(1000, 6000) // rasio 6:1 -> lebih dari 5 halaman A4
    const s = await pdfText(await snapshotPdfBlob(document.createElement('div'), opts))
    const n = pageCount(s)
    expect(n).toBeGreaterThanOrEqual(5)
    expect(s).toContain(`Halaman ${n} dari ${n}`)
  })

  it('galat bila tangkapan kosong', async () => {
    const { snapshotPdfBlob } = await import('./snapshotPdf')
    fakeCapture(0, 0)
    await expect(snapshotPdfBlob(document.createElement('div'), opts)).rejects.toThrow()
  })

  it('snapdom dimuat dinamis, bukan impor statis', async () => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync('src/lib/export/snapshotPdf.ts', 'utf8')
    expect(src).not.toMatch(/^import .*@zumer\/snapdom/m)
    expect(src).toMatch(/import\('@zumer\/snapdom'\)/)
  })
})
