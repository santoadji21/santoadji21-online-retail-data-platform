import type { MessageKey } from '../../i18n'

const KNOWN = ['Europe', 'Asia', 'Oceania', 'North America', 'South America', 'Africa'] as const

/** Kunci pesan label benua; nilai tak dikenal jatuh ke "Tidak tertentu". */
export function continentKey(c: string): MessageKey {
  if ((KNOWN as readonly string[]).includes(c)) return `countries.cn.${c.replace(' ', '')}` as MessageKey
  return 'countries.cn.Unspecified'
}
