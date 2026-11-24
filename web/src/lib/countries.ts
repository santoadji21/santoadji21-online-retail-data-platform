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
