import { useEffect, useState } from 'react'
import { colorVar } from './tokenVar'

/** Nama variabel CSS (tanpa var()) dari token, diturunkan dari `colorVar` (tema): satu sumber kebenaran. */
export function chartColorVar(token: string): string {
  return /^var\((--[^)]+)\)$/.exec(colorVar(token))![1]
}

function readColors(names: readonly string[]): Record<string, string> {
  const style = getComputedStyle(document.documentElement)
  const read = (token: string) => style.getPropertyValue(chartColorVar(token)).trim()
  // Cadangan netral turunan token: fg.default, lalu warna teks terhitung elemen akar (tanpa literal warna).
  const fallback = read('fg.default') || style.color || 'inherit'
  return Object.fromEntries(names.map((n) => [n, read(n) || fallback]))
}

/**
 * Warna aktual (string) dari token semantik untuk kanvas ECharts. Dihitung ulang ketika kelas
 * atau atribut mode warna di documentElement berubah.
 */
export function useChartColors(names: readonly string[]): Record<string, string> {
  const key = names.join('|')
  const [colors, setColors] = useState(() => readColors(names))
  useEffect(() => {
    const update = () => {
      const next = readColors(key.split('|'))
      setColors((prev) => (Object.keys(next).every((k) => prev[k] === next[k]) ? prev : next))
    }
    update()
    const mo = new MutationObserver(update)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] })
    return () => mo.disconnect()
  }, [key])
  return colors
}
