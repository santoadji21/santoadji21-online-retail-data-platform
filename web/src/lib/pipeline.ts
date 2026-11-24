import dayjs from 'dayjs'
import 'dayjs/locale/id'
import utc from 'dayjs/plugin/utc'
import { formatDecimal } from './format'

dayjs.extend(utc)

export interface RunRow {
  runId: string
  task: string
  status: string
  startedAt: string
  finishedAt?: string | null
  raw?: number | null
  processed?: number | null
  rejected?: number | null
}

export interface RunGroup {
  runId: string
  /** Baris task milik run, urutan sama dengan API (terbaru lebih dulu). */
  rows: RunRow[]
  /** Status baris terbaru (task terakhir yang tercatat) = status run. */
  status: string
  lastTask: string
  startedAt: string
  /** null bila ada task yang masih RUNNING atau belum ada waktu selesai. */
  finishedAt: string | null
  summary: { raw: number; processed: number; rejected: number } | null
}

/** Kelompokkan baris API per run_id; urutan grup = kemunculan pertama (API: terbaru lebih dulu). */
export function groupRuns(rows: RunRow[]): RunGroup[] {
  const map = new Map<string, RunRow[]>()
  for (const r of rows) {
    const list = map.get(r.runId)
    if (list) list.push(r)
    else map.set(r.runId, [r])
  }
  return [...map.entries()].map(([runId, rs]) => {
    const newest = rs[0]
    const times = (xs: string[]) => xs.map((x) => dayjs(x).valueOf()).filter(Number.isFinite)
    const starts = times(rs.map((r) => r.startedAt))
    const startedAt = starts.length ? new Date(Math.min(...starts)).toISOString() : newest.startedAt
    const running = rs.some((r) => r.status === 'RUNNING')
    const ends = times(rs.flatMap((r) => (r.finishedAt ? [r.finishedAt] : [])))
    const finishedAt = running || ends.length === 0 ? null : new Date(Math.max(...ends)).toISOString()
    const c = rs.find((r) => r.task === 'clean_to_processed' && r.raw != null && r.processed != null && r.rejected != null)
    return {
      runId,
      rows: rs,
      status: newest.status,
      lastTask: newest.task,
      startedAt,
      finishedAt,
      summary: c ? { raw: c.raw!, processed: c.processed!, rejected: c.rejected! } : null,
    }
  })
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return 'tidak tersedia'
  const d = dayjs.utc(iso)
  if (!d.isValid()) return 'tidak tersedia'
  return d.locale('id').format('D MMM YYYY, HH:mm:ss [UTC]')
}

/** Durasi hanya bila kedua waktu ada dan valid. */
export function formatDuration(start: string | null | undefined, end: string | null | undefined): string | null {
  if (!start || !end) return null
  const ms = dayjs(end).diff(dayjs(start))
  if (!Number.isFinite(ms) || ms < 0) return null
  const s = Math.round(ms / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return [h ? `${h} jam` : '', h || m ? `${m} menit` : '', `${sec} detik`].filter(Boolean).join(' ')
}

export const count = (n: number) => formatDecimal(String(n), { decimals: 0 })

const STATUS: Record<string, { palette: string; label: string }> = {
  SUCCESS: { palette: 'green', label: 'SUCCESS' },
  PASS: { palette: 'green', label: 'PASS' },
  FAILED: { palette: 'red', label: 'FAILED' },
  FAIL: { palette: 'red', label: 'FAIL' },
  RUNNING: { palette: 'blue', label: 'RUNNING' },
}
export const statusStyle = (s: string) => STATUS[s] ?? { palette: 'gray', label: s }
