import { messages as calendar } from './calendar'
import { messages as catalog } from './catalog'
import { messages as common } from './common'
import { messages as country } from './country'
import { messages as customers } from './customers'
import { messages as countries } from './countries'
import { messages as datepicker } from './datepicker'
import { messages as docs } from './docs'
import { messages as errors } from './errors'
import { messages as exportMsg } from './export'
import { messages as filters } from './filters'
import { messages as analytics } from './analytics'
import { messages as kpi } from './kpi'
import { messages as layout } from './layout'
import { messages as map } from './map'
import { messages as overview } from './overview'
import { messages as pipeline } from './pipeline'
import { messages as products } from './products'
import { messages as productsPage } from './productsPage'
import { messages as rfm } from './rfm'
import { messages as trend } from './trend'
import type { Lang } from '../core'

/** Domain -> pesan. Menambah domain baru: impor di atas lalu daftarkan di sini. */
export const DOMAINS = { calendar, catalog, common, country, countries, customers, datepicker, docs, errors, export: exportMsg, analytics, filters, kpi, layout, map, overview, pipeline, products, productsPage, rfm, trend }

type Domains = typeof DOMAINS
/** Gabungan semua kunci `domain.key`. */
export type MessageKey = { [P in keyof Domains & string]: `${P}.${keyof Domains[P]['id'] & string}` }[keyof Domains & string]

function flatten(lang: Lang): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [domain, m] of Object.entries(DOMAINS)) {
    for (const [k, v] of Object.entries(m[lang] as Record<string, string>)) out[`${domain}.${k}`] = v
  }
  return out
}

export const CATALOG: Record<Lang, Record<string, string>> = { id: flatten('id'), en: flatten('en') }
