import { system } from '../theme'

/** Nilai CSS var untuk token warna, mis. "rfm.atRisk" -> var(--chakra-colors-rfm-at-risk). Dari tema, bukan tebakan. */
export function colorVar(token: string): string {
  return system.token.var(`colors.${token}`)
}
