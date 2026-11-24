/** Persen gaya Indonesia, satu desimal: 12,3%. */
export const pct1 = (v: number) => `${v.toFixed(1).replace('.', ',')}%`

/** Revenue string Decimal -> sen (BigInt), tanpa float. */
export function toCents(v: string): bigint {
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(v.trim())
  if (!m) return 0n
  const c = BigInt(m[2] + (m[3] ?? '').slice(0, 2).padEnd(2, '0'))
  return m[1] ? -c : c
}
