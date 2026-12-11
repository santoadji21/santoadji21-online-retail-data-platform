/** retail-<dataset>[-<dari>_<sampai>]; dataset dibersihkan jadi huruf kecil, angka, dan tanda hubung. Ekstensi ditambah penulis tiap format. */
export function buildFilename(dataset: string, from?: string, to?: string): string {
  const slug = dataset
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  const base = `retail-${slug}`
  return from && to ? `${base}-${from}_${to}` : base
}
