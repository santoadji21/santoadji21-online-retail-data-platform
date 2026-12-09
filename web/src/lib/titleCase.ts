/** Meniru `tcase` prototipe: huruf pertama setelah awal/spasi/apostrof/tanda hubung dikapitalkan, sisanya huruf kecil. */
export function titleCase(name: string): string {
  return name.toLowerCase().replace(/(^|[\s'-])([a-z])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase())
}
