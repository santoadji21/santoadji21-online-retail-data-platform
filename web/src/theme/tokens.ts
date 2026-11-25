// Satu-satunya berkas yang boleh memuat literal warna (dijaga no-literal-colors.test.ts).
const v = (base: string, dark: string) => ({ value: { base, _dark: dark } })

export const rawColors = {
  blue: {
    300: { value: '#60a5fa' },
    500: { value: '#1f5fe0' },
    700: { value: '#1d4ed8' },
  },
}

export const semanticColors = {
  bg: {
    canvas: v('#eceef5', '#0f1220'),
    panel: v('#ffffff', '#181c2e'),
    subtle: v('#f4f4fa', '#202539'),
  },
  fg: {
    default: v('#1a202c', '#e8eaf2'),
    muted: v('#4a5568', '#a0a8bd'),
  },
  border: {
    subtle: v('#dde1ea', '#2a3048'),
  },
  // Cincin titik-titik donat: harus terlihat di atas bg.panel pada kedua mode (border.subtle terlalu pudar di mode terang).
  ring: {
    track: v('#c3c9d8', '#2a3048'),
  },
  // Garis grid grafik: harus terbaca di atas bg.panel pada kedua mode (border.subtle terlalu pudar untuk garis putus-putus).
  // Garis pemisah baris daftar (legenda donat): lebih gelap dari border.subtle di mode gelap agar tidak menyilaukan.
  divider: {
    line: v('#dde1ea', '#292f47'),
  },
  // Isian hari di dalam rentang date picker: lebih terang dari accent.subtle di mode gelap agar rentang terbaca terhadap panel.
  range: {
    fill: v('#e8f0ff', '#2b3f7a'),
  },
  grid: {
    line: v('#c3c9d8', '#454e6c'),
  },
  accent: {
    solid: v('#1f5fe0', '#5b8cff'),
    subtle: v('#e8f0ff', '#1b2a52'),
    fg: v('#1648b0', '#9db9ff'),
    contrast: v('#ffffff', '#0b1020'),
  },
  delta: {
    up: { fg: v('#15803d', '#4ade80'), bg: v('#dcfce7', '#12301f') },
    down: { fg: v('#b91c1c', '#f87171'), bg: v('#fee2e2', '#3a1618') },
  },
  partial: {
    // Periode parsial: isian solid berwarna sendiri (tanpa garis putus-putus), terpisah dari biru revenue dan kuning tahun lalu.
    fill: v('#a78bfa', '#8b7cf0'),
  },
  // Garis proyeksi Analytics: ungu yang terbaca >= 4.5:1 di atas bg.panel pada kedua mode (partial.fill terlalu pucat di mode terang).
  forecast: {
    line: v('#6d4fd6', '#a99cff'),
  },
  avgline: v('#e53e3e', '#fc8181'),
  avglineText: v('#c53030', '#fc8181'),
  heat: {
    low: v('#dbe7ff', '#1b2a52'),
    high: v('#1d4ed8', '#7aa2ff'),
  },
  // Matriks transisi segmen: empat tingkat intensitas (isian) dan teks di atasnya; kontras dijaga contrast.test.ts.
  matrix: {
    1: v('#e8f0ff', '#1b2a52'),
    2: v('#c3d6ff', '#2b3f7a'),
    3: v('#7aa2ff', '#4a6fd0'),
    4: v('#1d4ed8', '#9db9ff'),
  },
  matrixOn: {
    1: v('#1a202c', '#e8eaf2'),
    2: v('#1a202c', '#e8eaf2'),
    3: v('#0b1020', '#ffffff'),
    4: v('#ffffff', '#0b1020'),
  },
  map: {
    land: v('#e2e8f0', '#2a3048'),
  },
  rfm: {
    champions: v('#38b2ac', '#4fd1c5'),
    loyal: v('#2b6cb0', '#63a4e8'),
    new: v('#b7791f', '#d69e2e'),
    attention: v('#ecc94b', '#f6e05e'),
    atRisk: v('#285e61', '#3a8a8f'),
    lost: v('#90cdf4', '#3b6a94'),
  },
  // Teks DI ATAS isian segmen RFM (strip proporsi); dipilih agar kontras >= 4.5:1 per mode (contrast.test.ts).
  rfmOn: {
    champions: v('#0b1020', '#0b1020'),
    loyal: v('#ffffff', '#0b1020'),
    new: v('#0b1020', '#0b1020'),
    attention: v('#0b1020', '#0b1020'),
    atRisk: v('#ffffff', '#0b1020'),
    lost: v('#0b1020', '#ffffff'),
  },
  ly: {
    from: v('#fbbf24', '#fcd34d'),
    to: v('#f59e0b', '#d97706'),
  },
  bar: {
    from: v('#60a5fa', '#7aa2ff'),
    to: v('#1d4ed8', '#3b6cf0'),
    track: v('#eef1f8', '#2a3048'),
  },
  podium: {
    gold: {
      from: v('#fff7de', '#3a2f12'), to: v('#ffffff', '#181c2e'),
      icon: v('#b7791f', '#b7791f'), number: v('#7a4a00', '#fcd34d'),
      shadow: v('rgba(245,184,28,.22)', 'rgba(245,184,28,.12)'),
    },
    silver: {
      from: v('#eef1f6', '#262c3d'), to: v('#ffffff', '#181c2e'),
      icon: v('#64748b', '#64748b'), number: v('#3f4a5c', '#cbd5e1'),
    },
    bronze: {
      from: v('#fde9da', '#3a2518'), to: v('#ffffff', '#181c2e'),
      icon: v('#c05621', '#c05621'), number: v('#8a3a0f', '#fdba74'),
    },
  },
  kpi: {
    icon: {
      1: { from: v('#34d399', '#34d399'), to: v('#16a34a', '#15803d') },
      2: { from: v('#60a5fa', '#7aa2ff'), to: v('#1f5fe0', '#3b6cf0') },
      3: { from: v('#ffc46b', '#fcd34d'), to: v('#f59e0b', '#d97706') },
      4: { from: v('#ff8a9a', '#fb7185'), to: v('#e5314f', '#be123c') },
    },
  },
}

export const radii = {
  card: { value: '24px' },
  chip: { value: '12px' },
  pill: { value: '99px' },
}

export const shadows = {
  card: { value: '0 2px 16px rgba(40,40,90,.06)' },
  pop: { value: '0 12px 30px rgba(40,40,90,.18)' },
  soft: { value: '0 1px 6px rgba(40,40,90,.08)' },
}

export const fonts = {
  body: { value: "'Instrument Sans', system-ui, sans-serif" },
  heading: { value: "'Instrument Sans', system-ui, sans-serif" },
}
