import type { MessageKey } from '../i18n'

/** Satu tab di dalam kelompok menu; `to` adalah rute nyata (satu halaman = satu rute). */
export interface NavTab { to: string; label: MessageKey; end?: boolean }
export interface NavGroup {
  id: 'dashboard' | 'explore' | 'data' | 'docs'
  label: MessageKey
  tabs: NavTab[]
  /** Tautan tanpa query string filter (halaman yang tidak memakai filter). */
  plain?: boolean
}

/**
 * Satu-satunya sumber kebenaran navigasi: navbar menampilkan kelompok, bilah tab menampilkan tab kelompok aktif
 * (hanya bila >= 2). Menambah halaman baru = menambah satu tab di sini.
 */
export const NAV_GROUPS: NavGroup[] = [
  { id: 'dashboard', label: 'layout.navDashboard', tabs: [{ to: '/', label: 'layout.navOverview', end: true }, { to: '/analytics', label: 'layout.navAnalytics' }] },
  { id: 'explore', label: 'layout.navExplore', tabs: [{ to: '/products', label: 'layout.navProducts' }, { to: '/countries', label: 'layout.navCountries' }, { to: '/customers', label: 'layout.navCustomers' }] },
  { id: 'data', label: 'layout.navData', tabs: [{ to: '/pipeline', label: 'layout.navPipeline' }, { to: '/catalog', label: 'layout.navCatalog' }, { to: '/calendar', label: 'layout.navCalendar' }] },
  { id: 'docs', label: 'layout.navDocs', plain: true, tabs: [{ to: '/docs', label: 'layout.navDocs' }] },
]

/** Apakah `pathname` milik tab ini (tab `end` hanya cocok persis; lainnya juga cocok untuk anak rutenya). */
export function matchesTab(pathname: string, tab: NavTab): boolean {
  const p = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  return tab.end ? p === tab.to : p === tab.to || p.startsWith(`${tab.to}/`)
}

/** Kelompok yang memuat rute saat ini; undefined untuk rute di luar navigasi. */
export function activeGroup(pathname: string): NavGroup | undefined {
  return NAV_GROUPS.find((g) => g.tabs.some((t) => matchesTab(pathname, t)))
}
