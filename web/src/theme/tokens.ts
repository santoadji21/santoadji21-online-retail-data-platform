// Satu-satunya berkas yang boleh memuat literal warna (dijaga no-literal-colors.test.ts).
// `_light` ikut diisi karena token bawaan Chakra (bg.subtle, bg.panel, fg.muted, border.subtle, ...) memakai kondisi `_light`,
// yang lebih spesifik daripada `base`; tanpa ini nilai terang kita diam-diam kalah oleh bawaan Chakra di mode terang.
const v = (base: string, dark: string) => ({ value: { base, _light: base, _dark: dark } })

export const rawColors = {
  blue: {
    300: { value: '#60a5fa' },
    500: { value: '#1f5fe0' },
    700: { value: '#1d4ed8' },
  },
}

export const semanticColors = {
  bg: {
    canvas: v('#edf1f6', '#121317'),
    panel: v('#ffffff', '#222631'),
    subtle: v('#f4f7fa', '#2a3042'),
  },
  fg: {
    default: v('#1a202c', '#f1f3f9'),
    muted: v('#4a5568', '#a0a9c0'),
  },
  border: {
    subtle: v('#c6d0dd', '#2f374c'),
  },
  // Cincin titik-titik donat: harus terlihat di atas bg.panel pada kedua mode (border.subtle terlalu pudar di mode terang).
  ring: {
    track: v('#c2ccda', '#2f374c'),
  },
  // Garis grid grafik: harus terbaca di atas bg.panel pada kedua mode (border.subtle terlalu pudar untuk garis putus-putus).
  // Garis pemisah baris daftar (legenda donat): lebih gelap dari border.subtle di mode gelap agar tidak menyilaukan.
  divider: {
    line: v('#d3dbe6', '#2f374c'),
  },
  // Isian hari di dalam rentang date picker: lebih terang dari accent.subtle di mode gelap agar rentang terbaca terhadap panel.
  range: {
    fill: v('#e8f0ff', '#364488'),
  },
  grid: {
    line: v('#c2ccda', '#3a4358'),
  },
  // Blok kode halaman Docs (duduk langsung di atas bg.canvas, tanpa kartu): latar dan lima warna sintaks; kontras >= 4.5:1 di atas code.bg dijaga contrast.test.ts.
  code: {
    bg: v('#ffffff', '#1a1d27'),
    key: v('#6d4fd6', '#b88cff'),
    string: v('#137536', '#43d1a7'),
    literal: v('#a74a07', '#ff9a52'),
    punct: v('#4a5568', '#a0a9c0'),
    lineno: v('#667085', '#8a94ad'),
  },
  // Latar chip ikon dan lencana di Docs: abu slate di mode terang, tint berwarna di mode gelap; teksnya chipFg.* (kontras dijaga contrast.test.ts).
  tint: {
    key: v('#dfe5ee', '#2d2548'),
    string: v('#dfe5ee', '#1c3a37'),
    literal: v('#dfe5ee', '#3a2a24'),
    accent: v('#dfe5ee', '#2a3468'),
  },
  // Teks/ikon di atas tint.*: mode terang seragam hitam-slate (gaya dokumentasi tenang), mode gelap tetap berwarna per nada.
  chipFg: {
    key: v('#1e293b', '#b88cff'),
    string: v('#1e293b', '#43d1a7'),
    literal: v('#1e293b', '#ff9a52'),
    accent: v('#1e293b', '#a9b8ff'),
  },
  accent: {
    solid: v('#1f5fe0', '#5f78ec'),
    subtle: v('#e8f0ff', '#2a3468'),
    fg: v('#1648b0', '#a9b8ff'),
    contrast: v('#ffffff', '#10131c'),
  },
  delta: {
    up: { fg: v('#15803d', '#43d1a7'), bg: v('#dcfce7', '#1c3a37') },
    down: { fg: v('#b91c1c', '#ff5c82'), bg: v('#fee2e2', '#3d2330') },
  },
  partial: {
    // Periode parsial: isian solid berwarna sendiri (tanpa garis putus-putus), terpisah dari biru revenue dan kuning tahun lalu.
    fill: v('#a78bfa', '#9646ef'),
  },
  // Garis proyeksi Analytics: ungu yang terbaca >= 4.5:1 di atas bg.panel pada kedua mode (partial.fill terlalu pucat di mode terang).
  forecast: {
    line: v('#6d4fd6', '#b88cff'),
  },
  avgline: v('#e53e3e', '#ff5c82'),
  avglineText: v('#c53030', '#ff6b8e'),
  heat: {
    low: v('#dbe7ff', '#2a3468'),
    high: v('#1d4ed8', '#5f78ec'),
  },
  // Matriks transisi segmen: empat tingkat intensitas (isian) dan teks di atasnya; kontras dijaga contrast.test.ts.
  matrix: {
    1: v('#e8f0ff', '#2a3468'),
    2: v('#c3d6ff', '#36459a'),
    3: v('#7aa2ff', '#455ddc'),
    4: v('#1d4ed8', '#8396ff'),
  },
  matrixOn: {
    1: v('#1a202c', '#f1f3f9'),
    2: v('#1a202c', '#f1f3f9'),
    3: v('#0b1020', '#ffffff'),
    4: v('#ffffff', '#10131c'),
  },
  map: {
    land: v('#dde5ef', '#2f374c'),
  },
  rfm: {
    champions: v('#38b2ac', '#43d1a7'),
    loyal: v('#2b6cb0', '#5f78ec'),
    new: v('#b7791f', '#9646ef'),
    attention: v('#ecc94b', '#ff862e'),
    atRisk: v('#285e61', '#ff4d76'),
    lost: v('#90cdf4', '#8a94ad'),
  },
  // Teks DI ATAS isian segmen RFM (strip proporsi); dipilih agar kontras >= 4.5:1 per mode (contrast.test.ts).
  rfmOn: {
    champions: v('#0b1020', '#10131c'),
    loyal: v('#ffffff', '#10131c'),
    new: v('#0b1020', '#ffffff'),
    attention: v('#0b1020', '#10131c'),
    atRisk: v('#ffffff', '#10131c'),
    lost: v('#0b1020', '#10131c'),
  },
  ly: {
    from: v('#fbbf24', '#ff862e'),
    to: v('#f59e0b', '#e06a10'),
  },
  bar: {
    from: v('#60a5fa', '#6b82f0'),
    to: v('#1d4ed8', '#455ddc'),
    track: v('#e6ecf4', '#2f374c'),
  },
  podium: {
    gold: {
      from: v('#fff7de', '#3a2f22'), to: v('#ffffff', '#222631'),
      icon: v('#b7791f', '#e0af68'), number: v('#7a4a00', '#ffc16b'),
      shadow: v('rgba(245,184,28,.22)', 'rgba(245,184,28,.12)'),
    },
    silver: {
      from: v('#eef2f7', '#2a3042'), to: v('#ffffff', '#222631'),
      icon: v('#64748b', '#727c94'), number: v('#3f4a5c', '#a0a9c0'),
    },
    bronze: {
      from: v('#fde9da', '#3a2a24'), to: v('#ffffff', '#222631'),
      icon: v('#c05621', '#ff862e'), number: v('#8a3a0f', '#ff9b52'),
    },
  },
  kpi: {
    icon: {
      1: { from: v('#34d399', '#43d1a7'), to: v('#16a34a', '#2a9d7d') },
      2: { from: v('#60a5fa', '#6b82f0'), to: v('#1f5fe0', '#455ddc') },
      3: { from: v('#ffc46b', '#ff862e'), to: v('#f59e0b', '#e06a10') },
      4: { from: v('#ff8a9a', '#ff5c82'), to: v('#e5314f', '#f73463') },
    },
  },
}

export const radii = {
  card: { value: '24px' },
  chip: { value: '12px' },
  pill: { value: '99px' },
}

export const shadows = {
  card: { value: '0 2px 16px rgba(20,24,40,.07)' },
  pop: { value: '0 12px 30px rgba(20,24,40,.2)' },
  soft: { value: '0 1px 6px rgba(20,24,40,.09)' },
}

export const fonts = {
  body: { value: "'Instrument Sans', system-ui, sans-serif" },
  heading: { value: "'Instrument Sans', system-ui, sans-serif" },
}
