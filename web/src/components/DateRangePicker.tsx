import { Button, Field, Flex, Input, Text } from '@chakra-ui/react'
import dayjs from 'dayjs'
import customParseFormat from 'dayjs/plugin/customParseFormat'
import { Fragment, useEffect, useId, useState } from 'react'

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
 * Aturan: tiap input punya draft lokal (nilai antara saat mengetik tidak dikembalikan). Setelah
 * setiap edit KEDUA draft divalidasi ulang; galat dihitung ulang dari nol. Draft yang valid (atau
 * kosong) dikomit ke onChange, termasuk draft input lain yang tertunda dan kini valid; draft tidak
 * valid tidak mengubah nilai terkomit input itu. Konflik from > to diperiksa pada pasangan efektif
 * (yang akan dikomit, lihat `validate`); bila ada konflik, tidak ada yang dikomit.
 */
export function DateRangePicker({ value, onChange, min, max }: DateRangePickerProps) {
  const id = useId()
  const [draft, setDraft] = useState<Drafts>({ from: value.from ?? '', to: value.to ?? '' })
  const [last, setLast] = useState<Key>('from')

  // Sinkron dari luar (URL, back/forward, reset).
  useEffect(() => setDraft((d) => ({ ...d, from: value.from ?? '' })), [value.from])
  useEffect(() => setDraft((d) => ({ ...d, to: value.to ?? '' })), [value.to])

  const { errors } = validate(draft, value, last, min, max)

  const handle = (key: Key, el: HTMLInputElement) => {
    if (el.validity?.badInput) return // sedang mengetik, belum lengkap
    const next = { ...draft, [key]: el.value }
    setDraft(next)
    setLast(key)
    const { conflict, effective } = validate(next, value, key, min, max)
    if (conflict) return // invarian: onChange tidak pernah menerima from > to
    if (effective.from !== value.from || effective.to !== value.to) onChange(effective)
  }

  const errId = (k: Key) => `${id}-${k}-error`

  return (
    <Flex gap="2" align="flex-end" wrap="wrap">
      {(['from', 'to'] as const).map((k) => (
        <Fragment key={k}>
        {k === 'to' && <Text aria-hidden color="fg.muted" pb="1.5">–</Text>}
        <Field.Root w="auto">
          <Field.Label>{LABEL[k]}</Field.Label>
          <Input
            type="date"
            size="sm"
            min={k === 'from' ? min : (value.from ?? min)}
            max={k === 'from' ? (value.to ?? max) : max}
            value={draft[k]}
            aria-invalid={errors[k] ? true : undefined}
            aria-describedby={errors[k] ? errId(k) : undefined}
            onChange={(e) => handle(k, e.target)}
          />
        </Field.Root>
        </Fragment>
      ))}
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setDraft({ from: '', to: '' })
          onChange({})
        }}
      >
        Hapus rentang
      </Button>
      {(['from', 'to'] as const).map(
        (k) =>
          errors[k] && (
            <Text key={k} id={errId(k)} role="alert" color="fg.error" fontSize="sm" w="full">
              {errors[k]}
            </Text>
          ),
      )}
    </Flex>
  )
}
