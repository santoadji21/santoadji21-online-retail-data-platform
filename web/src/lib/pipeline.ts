import dayjs from 'dayjs'
import 'dayjs/locale/id'
import 'dayjs/locale/en'
import utc from 'dayjs/plugin/utc'
import { getLang, t } from '../i18n'
import { formatDecimal } from './format'

dayjs.extend(utc)

/** Baris task yang diminta dari API (batas API); dipakai halaman Pipeline & DQ dan Header supaya cache query dibagi. */
export const RUNS_FETCH_ROWS = 100

export interface RunRow {
  runId: string
  task: string
  status: string
  startedAt: string
  finishedAt?: string | null
  bronze?: number | null
  silver?: number | null
  quarantine?: number | null
}

export interface RunGroup {
  runId: string
  /** Baris task milik run, urutan sama dengan API (terbaru lebih dulu). */
  rows: RunRow[]
  /** Status turunan dari baris TERBARU per task (lihat deriveStatus). */
  status: string
  /** Task yang baris terbarunya FAILED. */
  failedTasks: string[]
  /** Ada task yang baris terbarunya RUNNING (terlepas dari status turunan). */
  running: boolean
  lastTask: string
  startedAt: string
  /** null bila ada task yang masih RUNNING atau belum ada waktu selesai. */
  finishedAt: string | null
  taskRows: number
  /** Baris tambahan untuk task yang sama. */
  retries: number
  summary: { bronze: number; silver: number; quarantine: number } | null
  /** Diisi halaman: jendela API mungkin memotong run ini. */
  incomplete?: boolean
}

const ms = (x?: string | null) => (x ? dayjs(x).valueOf() : NaN)

/** Baris terbaru per task: menurut startedAt, lalu finishedAt. */
function newestPerTask(rs: RunRow[]): RunRow[] {
  const best = new Map<string, RunRow>()
  for (const r of rs) {
    const cur = best.get(r.task)
    if (!cur) {
      best.set(r.task, r)
      continue
    }
    const ds = ms(r.startedAt) - ms(cur.startedAt)
    const df = (ms(r.finishedAt) || 0) - (ms(cur.finishedAt) || 0)
    if (ds > 0 || (ds === 0 && df > 0)) best.set(r.task, r)
  }
  return [...best.values()]
}

/** FAILED bila ada task terbarunya FAILED; lalu RUNNING; lalu SUCCESS bila semua SUCCESS; selain itu nilai tak dikenal apa adanya. */
function deriveStatus(latest: RunRow[]): string {
  if (latest.some((r) => r.status === 'FAILED')) return 'FAILED'
  if (latest.some((r) => r.status === 'RUNNING')) return 'RUNNING'
  const unknown = latest.find((r) => r.status !== 'SUCCESS')
  return unknown ? unknown.status : 'SUCCESS'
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
    const latest = newestPerTask(rs)
    const times = (xs: string[]) => xs.map((x) => dayjs(x).valueOf()).filter(Number.isFinite)
    const starts = times(rs.map((r) => r.startedAt))
    const startedAt = starts.length ? new Date(Math.min(...starts)).toISOString() : newest.startedAt
    // Berjalan hanya bila baris TERBARU suatu task RUNNING (baris RUNNING basi dari percobaan mati diabaikan).
    // Selesai = finishedAt terbesar dari semua baris yang bukan RUNNING (percobaan ulang ikut, sesuai label rentang).
    const running = latest.some((r) => r.status === 'RUNNING')
    const ends = times(rs.flatMap((r) => (r.status !== 'RUNNING' && r.finishedAt ? [r.finishedAt] : [])))
    const finishedAt = running || ends.length === 0 ? null : new Date(Math.max(...ends)).toISOString()
    const c = latest.find((r) => r.task === 'build_silver' && r.bronze != null && r.silver != null && r.quarantine != null)
    return {
      runId,
      rows: rs,
      status: deriveStatus(latest),
      running,
      failedTasks: latest.filter((r) => r.status === 'FAILED').map((r) => r.task),
      lastTask: newest.task,
      startedAt,
      finishedAt,
      taskRows: rs.length,
      retries: rs.length - latest.length,
      summary: c ? { bronze: c.bronze!, silver: c.silver!, quarantine: c.quarantine! } : null,
    }
  })
}

export function formatTime(iso: string | null | undefined): string {
  const na = t(getLang(), 'pipeline.na')
  if (!iso) return na
  const d = dayjs.utc(iso)
  if (!d.isValid()) return na
  return d.locale(getLang()).format('D MMM YYYY, HH:mm:ss [UTC]')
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
  const lang = getLang()
  return [
    h ? t(lang, 'pipeline.durHour', { n: h }) : '',
    h || m ? t(lang, 'pipeline.durMinute', { n: m }) : '',
    t(lang, 'pipeline.durSecond', { n: sec }),
  ].filter(Boolean).join(' ')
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

/**
 * Kode grup pendek untuk nama cek DQ, menurut nama: *_lake_to_db_* (berkas lake vs tabel: bronze, quarantine, silver)
 * LAKE, silver_to_fact_* SLV, gold_* GOLD, yearly_* YR, calendar_* CAL; selebihnya CORE (rekonsiliasi
 * bronze = silver + quarantine: rows, quantity, revenue, bronze_to_silver_db_rows).
 */
export function checkGroup(name: string): string {
  if (name.startsWith('gold_')) return 'GOLD'
  if (name.startsWith('yearly')) return 'YR'
  if (name.includes('_lake_to_db_')) return 'LAKE'
  if (name.startsWith('silver_to_fact')) return 'SLV'
  if (name.startsWith('calendar')) return 'CAL'
  return 'CORE'
}
