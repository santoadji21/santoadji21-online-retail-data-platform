import type { MessageKey } from '../i18n/messages'
import { MCP_CATALOG } from './mcpCatalog'

/** Satu halaman docs dalam urutan baca: label berupa kunci pesan (halaman tetap) atau nama tool apa adanya. */
export interface DocPage { path: string; label: { key: MessageKey } | { text: string } }

/** Urutan baca: tiga artikel, ringkasan dan sambungan konektor, lalu semua tool menurut urutan sidebar. */
export const DOC_PAGES: DocPage[] = [
  { path: '/docs', label: { key: 'docs.pageProduct' } },
  { path: '/docs/platform', label: { key: 'docs.pagePlatform' } },
  { path: '/docs/data', label: { key: 'docs.pageData' } },
  { path: '/docs/mcp', label: { key: 'docs.pageOverview' } },
  { path: '/docs/connect', label: { key: 'docs.pageConnect' } },
  ...MCP_CATALOG.flatMap((g) => g.tools).map((x) => ({ path: `/docs/tools/${x.name}`, label: { text: x.name } })),
]

/** Tetangga halaman pada `pathname`; null di ujung urutan atau bila halaman tidak dikenal. */
export function neighbours(pathname: string): { prev: DocPage | null; next: DocPage | null } {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  const i = DOC_PAGES.findIndex((p) => p.path === clean)
  if (i < 0) return { prev: null, next: null }
  return { prev: DOC_PAGES[i - 1] ?? null, next: DOC_PAGES[i + 1] ?? null }
}
