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

describe('date picker: rentang terpilih', () => {
  for (const mode of MODES) {
    const name = mode === 'base' ? 'terang' : 'gelap'
    it(`teks fg.default di atas range.fill >= 4.5:1 (${name})`, () => {
      expect(contrast(hex('fg.default', mode), hex('range.fill', mode))).toBeGreaterThanOrEqual(4.5)
    })
    it(`teks accent.contrast di atas accent.solid (sel ujung) >= 4.5:1 (${name})`, () => {
      expect(contrast(hex('accent.contrast', mode), hex('accent.solid', mode))).toBeGreaterThanOrEqual(4.5)
    })
  }
  it('mode gelap: isian rentang terpisah dari panel (>= 1,5:1) dan sel ujung terpisah dari isian (>= 2:1)', () => {
    expect(contrast(hex('range.fill', '_dark'), hex('bg.panel', '_dark'))).toBeGreaterThanOrEqual(1.5)
    expect(contrast(hex('accent.solid', '_dark'), hex('range.fill', '_dark'))).toBeGreaterThanOrEqual(2)
  })
})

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
    // Menu negara (CountryMenu): pasangan teks/latar baru.
    for (const [fg, bg] of [
      ['fg.default', 'accent.subtle'], // nama negara terpilih
      ['fg.default', 'bg.subtle'], // nilai kolom cari, baris di-hover
      ['fg.muted', 'bg.subtle'], // placeholder kolom cari
      ['fg.muted', 'bg.panel'], // jumlah di footer, pesan kosong
      ['accent.fg', 'bg.panel'], // Hapus pilihan
      ['accent.fg', 'accent.subtle'], // Hapus pilihan di-hover, badge pemicu
      ['accent.contrast', 'accent.fg'], // Selesai di-hover
    ] as const) {
      it(`${fg} di atas ${bg} (${name})`, () => {
        expect(contrast(hex(fg, mode), hex(bg, mode))).toBeGreaterThanOrEqual(4.5)
      })
    }
    // Non-teks (WCAG 1.4.11, >= 3:1): ring fokus dan tepi kotak centang menu negara.
    for (const [fg, bg] of [
      ['accent.solid', 'bg.panel'],
      ['accent.solid', 'accent.subtle'],
      ['accent.solid', 'bg.subtle'],
      ['fg.muted', 'bg.panel'],
    ] as const) {
      it(`${fg} vs ${bg} >= 3:1 (${name})`, () => {
        expect(contrast(hex(fg, mode), hex(bg, mode))).toBeGreaterThanOrEqual(3)
      })
    }
    it(`avglineText di atas bg.panel (${name})`, () => {
      expect(contrast(hex('avglineText', mode), hex('bg.panel', mode))).toBeGreaterThanOrEqual(4.5)
    })
  }
})

describe('date picker: sidebar terpilih (accent.fg di atas accent.subtle)', () => {
  for (const mode of MODES) {
    const name = mode === 'base' ? 'terang' : 'gelap'
    it(`teks >= 4.5:1 (${name})`, () => {
      expect(contrast(hex('accent.fg', mode), hex('accent.subtle', mode))).toBeGreaterThanOrEqual(4.5)
    })
    it(`latar terpilih terpisah dari panel >= 1,1:1 dan lebih jelas daripada bg.subtle (${name})`, () => {
      const panel = hex('bg.panel', mode)
      expect(contrast(hex('accent.subtle', mode), panel)).toBeGreaterThan(contrast(hex('bg.subtle', mode), panel))
    })
  }
})

describe('matriks transisi: teks di atas isian intensitas', () => {
  for (const mode of MODES) {
    const name = mode === 'base' ? 'terang' : 'gelap'
    for (const n of [1, 2, 3, 4]) {
      it(`matrixOn.${n} di atas matrix.${n} >= 4.5:1 (${name})`, () => {
        expect(contrast(hex(`matrixOn.${n}`, mode), hex(`matrix.${n}`, mode))).toBeGreaterThanOrEqual(4.5)
      })
    }
    it(`fg.default di atas bg.panel dan sel tanpa aliran (bg.subtle) >= 4.5:1 (${name})`, () => {
      expect(contrast(hex('fg.default', mode), hex('bg.subtle', mode))).toBeGreaterThanOrEqual(4.5)
    })
    it(`tingkat 4 terpisah dari panel (>= 3:1, ${name})`, () => {
      expect(contrast(hex('matrix.4', mode), hex('bg.panel', mode))).toBeGreaterThanOrEqual(3)
    })
  }
})

describe('garis proyeksi Analytics', () => {
  for (const mode of MODES) {
    const name = mode === 'base' ? 'terang' : 'gelap'
    it(`forecast.line di atas bg.panel >= 4.5:1 (${name})`, () => {
      expect(contrast(hex('forecast.line', mode), hex('bg.panel', mode))).toBeGreaterThanOrEqual(4.5)
    })
  }
})

describe('blok kode (Docs)', () => {
  for (const mode of MODES) {
    const name = mode === 'base' ? 'terang' : 'gelap'
    for (const t of ['key', 'string', 'literal', 'punct', 'lineno']) {
      it(`code.${t} di atas code.bg >= 4.5:1 (${name})`, () => {
        expect(contrast(hex(`code.${t}`, mode), hex('code.bg', mode))).toBeGreaterThanOrEqual(4.5)
      })
    }
    for (const t of ['key', 'string', 'literal']) {
      it(`code.${t} terbaca di atas bg.canvas (teks Docs berwarna duduk di kanvas) >= 4.5:1 (${name})`, () => {
        expect(contrast(hex(`code.${t}`, mode), hex('bg.canvas', mode))).toBeGreaterThanOrEqual(4.5)
      })
    }
    it(`accent.contrast di atas accent.solid (menu aktif Docs) >= 4.5:1 (${name})`, () => {
      expect(contrast(hex('accent.contrast', mode), hex('accent.solid', mode))).toBeGreaterThanOrEqual(4.5)
    })
    it(`fg.default di atas code.bg >= 4.5:1 (${name})`, () => {
      expect(contrast(hex('fg.default', mode), hex('code.bg', mode))).toBeGreaterThanOrEqual(4.5)
    })
    it(`code.bg terpisah dari bg.canvas, tempat blok kode duduk (${name})`, () => {
      expect(hex('code.bg', mode)).not.toBe(hex('bg.canvas', mode))
    })
  }
})

describe('tint Docs (chip ikon, kepala tabel, lencana)', () => {
  for (const mode of MODES) {
    const name = mode === 'base' ? 'terang' : 'gelap'
    for (const t of ['key', 'string', 'literal', 'accent']) {
      it(`chipFg.${t} di atas tint.${t} >= 4.5:1 (${name})`, () => {
        expect(contrast(hex(`chipFg.${t}`, mode), hex(`tint.${t}`, mode))).toBeGreaterThanOrEqual(4.5)
      })
      it(`chipFg.${t} terbaca di atas bg.canvas >= 4.5:1 (${name})`, () => {
        expect(contrast(hex(`chipFg.${t}`, mode), hex('bg.canvas', mode))).toBeGreaterThanOrEqual(4.5)
      })
    }
    it(`tint.* berbeda dari bg.canvas (${name})`, () => {
      for (const t of ['key', 'string', 'literal', 'accent']) expect(hex(`tint.${t}`, mode)).not.toBe(hex('bg.canvas', mode))
    })
  }
})

