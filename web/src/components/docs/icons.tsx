import {
  IconBook2, IconCalendarEvent, IconChartBar, IconDatabase, IconFilter, IconFolders, IconHourglass,
  IconLayoutDashboard, IconPlugConnected, IconRoute, IconShieldCheck, IconStack2, IconTerminal2, IconUsers,
  type Icon,
} from '@tabler/icons-react'
import type { SectionIcon } from '../../docs/articles'

/** Ikon Tabler per bagian artikel. Nama diberi di articles.ts supaya struktur id/en tetap sama. */
export const SECTION_ICONS: Record<SectionIcon, Icon> = {
  users: IconUsers,
  database: IconDatabase,
  layout: IconLayoutDashboard,
  chart: IconChartBar,
  book: IconBook2,
  clock: IconHourglass,
  route: IconRoute,
  shield: IconShieldCheck,
  stack: IconStack2,
  plug: IconPlugConnected,
  terminal: IconTerminal2,
  folders: IconFolders,
  filter: IconFilter,
  calendar: IconCalendarEvent,
}
