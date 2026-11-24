import { Button, Flex, Input, Text } from '@chakra-ui/react'
import dayjs from 'dayjs'
import customParseFormat from 'dayjs/plugin/customParseFormat'
import { Fragment, useEffect, useId, useRef, useState } from 'react'

dayjs.extend(customParseFormat)

export interface DateRange {
  from?: string
  to?: string
}

export interface DateRangePickerProps {
  value: DateRange
  onChange: (next: DateRange) => void
  min: string
  max: string
}

type Key = 'from' | 'to'
type Drafts = Record<Key, string>
const DEBOUNCE_MS = 400
const LABEL: Record<Key, string> = { from: 'Dari tanggal', to: 'Sampai tanggal' }

/** Galat satu draft saja (bentuk, rentang [min,max], tanggal kalender); null bila kosong atau valid. */
function fieldError(key: Key, v: string, min: string, max: string): string | null {
  if (v === '') return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return `${LABEL[key]}: format tanggal tidak valid`
  if (v < min || v > max) return `${LABEL[key]}: tanggal ${v} di luar rentang data (${min} s/d ${max})`
  if (!dayjs(v, 'YYYY-MM-DD', true).isValid()) return `${LABEL[key]}: format tanggal tidak valid`
  return null
}

/**
 * Validasi diturunkan penuh dari draft dan nilai terkomit (tidak disimpan).
 * Pasangan efektif = draft valid tiap input (kosong -> undefined), atau nilai terkomit input itu bila
 * draftnya tidak valid. Itulah pasangan yang akan dikomit; bila from > to ada konflik dan tidak ada
 * yang dikomit. Galat konflik ditempelkan pada input yang terakhir diedit (`last`), kecuali input itu
 * sudah punya galat sendiri; maka ditempelkan pada input lainnya (yang draft validnya tertahan).
 */
function validate(d: Drafts, value: DateRange, last: Key, min: string, max: string) {
  const errors: Partial<Record<Key, string>> = {}
  for (const k of ['from', 'to'] as const) {
    const e = fieldError(k, d[k], min, max)
    if (e) errors[k] = e
  }
  const eff = (k: Key): string | undefined => (errors[k] ? value[k] : d[k] === '' ? undefined : d[k])
  const effective: DateRange = { from: eff('from'), to: eff('to') }
  const conflict = effective.from !== undefined && effective.to !== undefined && effective.from > effective.to
  if (conflict) {
    const other: Key = last === 'from' ? 'to' : 'from'
    const target = errors[last] && !errors[other] ? other : last
    errors[target] =
      target === 'from'
        ? `${LABEL.from}: tanggal mulai tidak boleh setelah tanggal akhir`
        : `${LABEL.to}: tanggal akhir tidak boleh sebelum tanggal mulai`
  }
  return { errors, conflict, effective }
}

/**
 * Pemilih rentang tanggal sementara berbasis <input type="date"> bawaan browser.
 * Sengaja terisolasi dengan antarmuka sempit supaya bisa diganti desain pemilik nanti.
 *
 * Tampilan: tanpa rentang, kedua input menampilkan batas data (min/max) sementara nilai terkomit tetap
 * undefined. Mengubah salah satu tanggal menetapkan keduanya (yang lain memakai batasnya); pasangan yang
 * sama dengan batas penuh dinormalkan kembali ke "tanpa rentang" (onChange({})).
 *
 * Validasi dan komit ditunda sampai pengguna berhenti mengetik (400 ms), blur, atau Enter.
 *
 * Aturan validasi: tiap input punya draft lokal (nilai antara saat mengetik tidak dikembalikan). Setelah
 * setiap edit KEDUA draft divalidasi ulang; galat dihitung ulang dari nol. Draft yang tidak valid tidak
 * mengubah nilai terkomit input itu. Konflik from > to diperiksa pada pasangan efektif (lihat `validate`);
 * bila ada konflik, tidak ada yang dikomit (onChange tidak pernah menerima from > to).
 */
export function DateRangePicker({ value, onChange, min, max }: DateRangePickerProps) {
  const id = useId()
  // `draft` = isi input saat ini (langsung); `settled` = draft yang sudah divalidasi/dikomit (setelah jeda
  // 400 ms, blur, atau Enter). Galat dihitung dari `settled`, jadi mengetik tahun (0002, 0020, 0201, 2010)
  // tidak memunculkan galat sementara dan tidak memicu fetch untuk nilai antara.
  const [draft, setDraft] = useState<Drafts>({ from: value.from ?? '', to: value.to ?? '' })
  const [settled, setSettled] = useState<Drafts>(draft)
  const [last, setLast] = useState<Key>('from')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const pending = useRef<{ next: Drafts; key: Key } | null>(null)
  const latest = useRef({ value, onChange, min, max })
  latest.current = { value, onChange, min, max }

  const cancel = () => {
    clearTimeout(timer.current)
    pending.current = null
  }
  useEffect(() => cancel, [])

  // Sinkron dari luar (URL, back/forward, reset).
  useEffect(() => {
    cancel()
    setDraft((d) => ({ ...d, from: value.from ?? '' }))
    setSettled((d) => ({ ...d, from: value.from ?? '' }))
  }, [value.from])
  useEffect(() => {
    cancel()
    setDraft((d) => ({ ...d, to: value.to ?? '' }))
    setSettled((d) => ({ ...d, to: value.to ?? '' }))
  }, [value.to])

  const { errors } = validate(settled, value, last, min, max)
  const hasRange = value.from !== undefined || value.to !== undefined

  const settle = (next: Drafts, key: Key) => {
    const cur = latest.current
    setSettled(next)
    setLast(key)
    const { conflict, effective } = validate(next, cur.value, key, cur.min, cur.max)
    if (conflict) return
    const from = effective.from ?? cur.min
    const to = effective.to ?? cur.max
    const nextValue: DateRange = from === cur.min && to === cur.max ? {} : { from, to }
    if (nextValue.from !== cur.value.from || nextValue.to !== cur.value.to) cur.onChange(nextValue)
  }
  const flush = () => {
    const p = pending.current
    cancel()
    if (p) settle(p.next, p.key)
  }

  const handle = (key: Key, el: HTMLInputElement) => {
    if (el.validity?.badInput) return // sedang mengetik, belum lengkap
    const next = { ...draft, [key]: el.value }
    setDraft(next)
    clearTimeout(timer.current)
    pending.current = { next, key }
    timer.current = setTimeout(flush, DEBOUNCE_MS)
  }

  const errId = (k: Key) => `${id}-${k}-error`
  const bound: Drafts = { from: min, to: max }

  return (
    <Flex gap="1.5" align="center" wrap="wrap">
      {(['from', 'to'] as const).map((k) => (
        <Fragment key={k}>
          {k === 'to' && <Text aria-hidden color="fg.muted">–</Text>}
          <Input
            type="date"
            aria-label={LABEL[k]}
            fontSize="13px"
            h="9"
            px="2.5"
            w="auto"
            border="0"
            bg="bg.panel"
            boxShadow="soft"
            borderRadius="chip"
            min={k === 'from' ? min : (value.from ?? min)}
            max={k === 'from' ? (value.to ?? max) : max}
            value={draft[k] || bound[k]}
            aria-invalid={errors[k] ? true : undefined}
            aria-describedby={errors[k] ? errId(k) : undefined}
            onChange={(e) => handle(k, e.target)}
            onBlur={flush}
            onKeyDown={(e) => e.key === 'Enter' && flush()}
          />
        </Fragment>
      ))}
      {hasRange && (
        <Button
          size="xs"
          variant="ghost"
          color="accent.solid"
          fontSize="13px"
          onClick={() => {
            cancel()
            setDraft({ from: '', to: '' })
            setSettled({ from: '', to: '' })
            onChange({})
          }}
        >
          Hapus rentang
        </Button>
      )}
      {(['from', 'to'] as const).map(
        (k) =>
          errors[k] && (
            <Text key={k} id={errId(k)} aria-live="polite" color="fg.error" fontSize="sm" w="full">
              {errors[k]}
            </Text>
          ),
      )}
    </Flex>
  )
}
