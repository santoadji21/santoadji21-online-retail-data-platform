/** Nama negara dataset -> nama pada world-atlas; null bila tidak punya poligon. */
const ALIAS: Record<string, string | null> = {
  EIRE: 'Ireland',
  USA: 'United States of America',
  RSA: 'South Africa',
  'Channel Islands': null,
  Unspecified: null,
  'European Community': null,
  'Czech Republic': 'Czechia',
  // Tidak ada di atlas 110m (terlalu kecil).
  'Hong Kong': null,
  Singapore: null,
  Malta: null,
  Bahrain: null,
}

export function atlasName(country: string): string | null {
  return Object.prototype.hasOwnProperty.call(ALIAS, country) ? ALIAS[country] : country
}
