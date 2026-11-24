export const MAX_COUNTRY_LENGTH = 60

/** Menambah nama negara dari teks (dipisah koma): trim, buang kosong/terlalu panjang, dedupe tanpa peduli huruf. */
export function addCountries(existing: readonly string[], text: string): string[] {
  const out = [...existing]
  const seen = new Set(out.map((c) => c.toLowerCase()))
  for (const raw of text.split(',')) {
    const name = raw.trim()
    if (!name || name.length > MAX_COUNTRY_LENGTH || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    out.push(name)
  }
  return out
}

/** Seperti addCountries, tetapi juga melaporkan nama yang dibuang karena terlalu panjang. */
export function addCountriesDetailed(existing: readonly string[], text: string): { list: string[]; tooLong: boolean } {
  const tooLong = text.split(',').some((r) => r.trim().length > MAX_COUNTRY_LENGTH)
  return { list: addCountries(existing, text), tooLong }
}

/** Kode ISO 3166-1 alfa-2 (huruf kecil) untuk nama negara pada dataset UCI Online Retail II; null bila tidak ada bendera tunggal (Channel Islands, West Indies, Unspecified). */
const ISO: Record<string, string | null> = {
  'United Kingdom': 'gb', EIRE: 'ie', Germany: 'de', France: 'fr', Netherlands: 'nl', Spain: 'es', Belgium: 'be',
  Switzerland: 'ch', Portugal: 'pt', Australia: 'au', Norway: 'no', Italy: 'it', 'Channel Islands': null, 'West Indies': null,
  Finland: 'fi', Cyprus: 'cy', Sweden: 'se', Unspecified: null, Austria: 'at', Denmark: 'dk', Japan: 'jp',
  Poland: 'pl', Israel: 'il', USA: 'us', 'Hong Kong': 'hk', Singapore: 'sg', Iceland: 'is', Canada: 'ca',
  Greece: 'gr', Malta: 'mt', 'United Arab Emirates': 'ae', 'European Community': 'eu', RSA: 'za', Lebanon: 'lb',
  Lithuania: 'lt', Brazil: 'br', 'Czech Republic': 'cz', Bahrain: 'bh', 'Saudi Arabia': 'sa',
  Korea: 'kr', Nigeria: 'ng', Thailand: 'th',
}

export function countryIso(name: string): string | null {
  return Object.prototype.hasOwnProperty.call(ISO, name) ? ISO[name] : null
}
