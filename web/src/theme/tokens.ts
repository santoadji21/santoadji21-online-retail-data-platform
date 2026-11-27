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
    canvas: v('#edf1f6', '#08090c'),
    panel: v('#ffffff', '#17181d'),
    subtle: v('#f4f7fa', '#1f2026'),
  },
  fg: {
    default: v('#1a202c', '#f5f6f8'),
    muted: v('#4a5568', '#9b9ca8'),
  },
  border: {
    subtle: v('#c6d0dd', '#2a2c34'),
  },
  // Cincin titik-titik donat: harus terlihat di atas bg.panel pada kedua mode (border.subtle terlalu pudar di mode terang).
  ring: {
    track: v('#c2ccda', '#2a2c34'),
  },
  // Garis grid grafik: harus terbaca di atas bg.panel pada kedua mode (border.subtle terlalu pudar untuk garis putus-putus).
  // Garis pemisah baris daftar (legenda donat): lebih gelap dari border.subtle di mode gelap agar tidak menyilaukan.
  divider: {
    line: v('#d3dbe6', '#2a2c34'),
  },
  // Isian hari di dalam rentang date picker: lebih terang dari accent.subtle di mode gelap agar rentang terbaca terhadap panel.
  range: {
    fill: v('#e8f0ff', '#30427a'),
  },
  grid: {
    line: v('#c2ccda', '#34363f'),
  },
  // Blok kode halaman Docs (duduk langsung di atas bg.canvas, tanpa kartu): latar dan lima warna sintaks; kontras >= 4.5:1 di atas code.bg dijaga contrast.test.ts.
  code: {
    bg: v('#ffffff', '#0f1013'),
    key: v('#6d4fd6', '#b88cff'),
    string: v('#137536', '#6ee7a0'),
    literal: v('#a74a07', '#ff9a52'),
    punct: v('#4a5568', '#9b9ca8'),
    lineno: v('#667085', '#8a8b96'),
  },
  // Latar chip ikon dan lencana di Docs: abu slate di mode terang, tint berwarna di mode gelap; teksnya chipFg.* (kontras dijaga contrast.test.ts).
  tint: {
    key: v('#dfe5ee', '#2d2548'),
    string: v('#dfe5ee', '#163826'),
    literal: v('#dfe5ee', '#3a2a24'),
    accent: v('#dfe5ee', '#1c2440'),
  },
  // Teks/ikon di atas tint.*: mode terang seragam hitam-slate (gaya dokumentasi tenang), mode gelap tetap berwarna per nada.
  chipFg: {
    key: v('#1e293b', '#b88cff'),
    string: v('#1e293b', '#6ee7a0'),
    literal: v('#1e293b', '#ff9a52'),
    accent: v('#1e293b', '#9db8ff'),
  },
  accent: {
    solid: v('#1f5fe0', '#6d93ff'),
    subtle: v('#e8f0ff', '#1c2440'),
    fg: v('#1648b0', '#9db8ff'),
    contrast: v('#ffffff', '#0a0b0e'),
  },
  delta: {
    up: { fg: v('#15803d', '#6ee7a0'), bg: v('#dcfce7', '#163826') },
    down: { fg: v('#b91c1c', '#ff7070'), bg: v('#fee2e2', '#3a1c1f') },
  },
  partial: {
    // Periode parsial: isian solid berwarna sendiri (tanpa garis putus-putus), terpisah dari biru revenue dan kuning tahun lalu.
    fill: v('#a78bfa', '#9646ef'),
  },
  // Garis proyeksi Analytics: ungu yang terbaca >= 4.5:1 di atas bg.panel pada kedua mode (partial.fill terlalu pucat di mode terang).
  forecast: {
    line: v('#6d4fd6', '#b88cff'),
  },
  avgline: v('#e53e3e', '#ff7070'),
  avglineText: v('#c53030', '#ff8585'),
  heat: {
    low: v('#dbe7ff', '#1c2440'),
    high: v('#1d4ed8', '#6d93ff'),
  },
  // Matriks transisi segmen: empat tingkat intensitas (isian) dan teks di atasnya; kontras dijaga contrast.test.ts.
  matrix: {
    1: v('#e8f0ff', '#1c2440'),
    2: v('#c3d6ff', '#2c3d78'),
    3: v('#7aa2ff', '#3d66dc'),
    4: v('#1d4ed8', '#86a8ff'),
  },
  matrixOn: {
    1: v('#1a202c', '#f5f6f8'),
    2: v('#1a202c', '#f5f6f8'),
    3: v('#0b1020', '#ffffff'),
    4: v('#ffffff', '#0a0b0e'),
  },
  map: {
    land: v('#dde5ef', '#2a2c34'),
  },
  rfm: {
    champions: v('#38b2ac', '#6ee7a0'),
    loyal: v('#2b6cb0', '#6d93ff'),
    new: v('#b7791f', '#9646ef'),
    attention: v('#ecc94b', '#ffd666'),
    atRisk: v('#285e61', '#ff6b6b'),
    lost: v('#90cdf4', '#8a8b96'),
  },
  // Teks DI ATAS isian segmen RFM (strip proporsi); dipilih agar kontras >= 4.5:1 per mode (contrast.test.ts).
  rfmOn: {
    champions: v('#0b1020', '#0a0b0e'),
    loyal: v('#ffffff', '#0a0b0e'),
    new: v('#0b1020', '#ffffff'),
    attention: v('#0b1020', '#0a0b0e'),
    atRisk: v('#ffffff', '#0a0b0e'),
    lost: v('#0b1020', '#0a0b0e'),
  },
  ly: {
    from: v('#fbbf24', '#ffd666'),
    to: v('#f59e0b', '#f5b942'),
  },
  bar: {
    from: v('#60a5fa', '#6d9bff'),
    to: v('#1d4ed8', '#4c78f0'),
    track: v('#e6ecf4', '#2a2c34'),
  },
  podium: {
    gold: {
      from: v('#fff7de', '#3a2f22'), to: v('#ffffff', '#17181d'),
      icon: v('#b7791f', '#e0af68'), number: v('#7a4a00', '#ffc16b'),
      shadow: v('rgba(245,184,28,.22)', 'rgba(245,184,28,.12)'),
    },
    silver: {
      from: v('#eef2f7', '#1f2026'), to: v('#ffffff', '#17181d'),
      icon: v('#64748b', '#7b7c88'), number: v('#3f4a5c', '#9b9ca8'),
    },
    bronze: {
      from: v('#fde9da', '#3a2a24'), to: v('#ffffff', '#17181d'),
      icon: v('#c05621', '#ff862e'), number: v('#8a3a0f', '#ff9b52'),
    },
  },
  kpi: {
    icon: {
      1: { from: v('#34d399', '#6ee7a0'), to: v('#16a34a', '#3fc27c') },
      2: { from: v('#60a5fa', '#6d9bff'), to: v('#1f5fe0', '#4c78f0') },
      3: { from: v('#ffc46b', '#ffd666'), to: v('#f59e0b', '#f5b942') },
      4: { from: v('#ff8a9a', '#ff7070'), to: v('#e5314f', '#f05252') },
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
