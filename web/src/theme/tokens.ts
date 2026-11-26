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
    canvas: v('#f0f1f4', '#16161e'),
    panel: v('#ffffff', '#1a1b26'),
    subtle: v('#f5f6f8', '#24283b'),
  },
  fg: {
    default: v('#1a202c', '#c0caf5'),
    muted: v('#4a5568', '#9aa5ce'),
  },
  border: {
    subtle: v('#d8dbe1', '#292e42'),
  },
  // Cincin titik-titik donat: harus terlihat di atas bg.panel pada kedua mode (border.subtle terlalu pudar di mode terang).
  ring: {
    track: v('#c4c8d0', '#3b4261'),
  },
  // Garis grid grafik: harus terbaca di atas bg.panel pada kedua mode (border.subtle terlalu pudar untuk garis putus-putus).
  // Garis pemisah baris daftar (legenda donat): lebih gelap dari border.subtle di mode gelap agar tidak menyilaukan.
  divider: {
    line: v('#dcdfe4', '#292e42'),
  },
  // Isian hari di dalam rentang date picker: lebih terang dari accent.subtle di mode gelap agar rentang terbaca terhadap panel.
  range: {
    fill: v('#e8f0ff', '#33467c'),
  },
  grid: {
    line: v('#c4c8d0', '#414868'),
  },
  accent: {
    solid: v('#1f5fe0', '#7aa2f7'),
    subtle: v('#e8f0ff', '#283457'),
    fg: v('#1648b0', '#9ab8fa'),
    contrast: v('#ffffff', '#16161e'),
  },
  delta: {
    up: { fg: v('#15803d', '#9ece6a'), bg: v('#dcfce7', '#202f27') },
    down: { fg: v('#b91c1c', '#f7768e'), bg: v('#fee2e2', '#37212d') },
  },
  partial: {
    // Periode parsial: isian solid berwarna sendiri (tanpa garis putus-putus), terpisah dari biru revenue dan kuning tahun lalu.
    fill: v('#a78bfa', '#9d7cd8'),
  },
  // Garis proyeksi Analytics: ungu yang terbaca >= 4.5:1 di atas bg.panel pada kedua mode (partial.fill terlalu pucat di mode terang).
  forecast: {
    line: v('#6d4fd6', '#bb9af7'),
  },
  avgline: v('#e53e3e', '#f7768e'),
  avglineText: v('#c53030', '#f7768e'),
  heat: {
    low: v('#dbe7ff', '#283457'),
    high: v('#1d4ed8', '#7aa2f7'),
  },
  // Matriks transisi segmen: empat tingkat intensitas (isian) dan teks di atasnya; kontras dijaga contrast.test.ts.
  matrix: {
    1: v('#e8f0ff', '#283457'),
    2: v('#c3d6ff', '#33467c'),
    3: v('#7aa2ff', '#3d59a1'),
    4: v('#1d4ed8', '#7aa2f7'),
  },
  matrixOn: {
    1: v('#1a202c', '#c0caf5'),
    2: v('#1a202c', '#c0caf5'),
    3: v('#0b1020', '#ffffff'),
    4: v('#ffffff', '#16161e'),
  },
  map: {
    land: v('#e0e3e8', '#292e42'),
  },
  rfm: {
    champions: v('#38b2ac', '#73daca'),
    loyal: v('#2b6cb0', '#7aa2f7'),
    new: v('#b7791f', '#9ece6a'),
    attention: v('#ecc94b', '#e0af68'),
    atRisk: v('#285e61', '#ff9e64'),
    lost: v('#90cdf4', '#565f89'),
  },
  // Teks DI ATAS isian segmen RFM (strip proporsi); dipilih agar kontras >= 4.5:1 per mode (contrast.test.ts).
  rfmOn: {
    champions: v('#0b1020', '#16161e'),
    loyal: v('#ffffff', '#16161e'),
    new: v('#0b1020', '#16161e'),
    attention: v('#0b1020', '#16161e'),
    atRisk: v('#ffffff', '#16161e'),
    lost: v('#0b1020', '#ffffff'),
  },
  ly: {
    from: v('#fbbf24', '#e0af68'),
    to: v('#f59e0b', '#c4863a'),
  },
  bar: {
    from: v('#60a5fa', '#7aa2f7'),
    to: v('#1d4ed8', '#3d59a1'),
    track: v('#eceef2', '#292e42'),
  },
  podium: {
    gold: {
      from: v('#fff7de', '#332d20'), to: v('#ffffff', '#1a1b26'),
      icon: v('#b7791f', '#e0af68'), number: v('#7a4a00', '#e0af68'),
      shadow: v('rgba(245,184,28,.22)', 'rgba(245,184,28,.12)'),
    },
    silver: {
      from: v('#eff1f4', '#24283b'), to: v('#ffffff', '#1a1b26'),
      icon: v('#64748b', '#737aa2'), number: v('#3f4a5c', '#a9b1d6'),
    },
    bronze: {
      from: v('#fde9da', '#33261f'), to: v('#ffffff', '#1a1b26'),
      icon: v('#c05621', '#ff9e64'), number: v('#8a3a0f', '#ff9e64'),
    },
  },
  kpi: {
    icon: {
      1: { from: v('#34d399', '#9ece6a'), to: v('#16a34a', '#5c9a3a') },
      2: { from: v('#60a5fa', '#7aa2f7'), to: v('#1f5fe0', '#3d59a1') },
      3: { from: v('#ffc46b', '#e0af68'), to: v('#f59e0b', '#c4863a') },
      4: { from: v('#ff8a9a', '#f7768e'), to: v('#e5314f', '#c53b53') },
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
