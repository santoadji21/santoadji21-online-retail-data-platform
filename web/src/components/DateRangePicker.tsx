import { Button, Field, Flex, Input, Text } from '@chakra-ui/react'
import dayjs from 'dayjs'
import customParseFormat from 'dayjs/plugin/customParseFormat'
import { useEffect, useState } from 'react'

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

const isIsoDate = (v: string) => dayjs(v, 'YYYY-MM-DD', true).isValid()

/**
 * Pemilih rentang tanggal sementara berbasis <input type="date"> bawaan browser.
 * Sengaja terisolasi dengan antarmuka sempit supaya bisa diganti desain pemilik nanti.
 * Tiap input punya draft lokal: nilai antara saat mengetik tidak dikembalikan; onChange
 * hanya dipanggil bila draft lengkap, valid, dalam [min, max], dan from <= to.
 */
export function DateRangePicker({ value, onChange, min, max }: DateRangePickerProps) {
  const [draft, setDraft] = useState({ from: value.from ?? '', to: value.to ?? '' })
  type Key = 'from' | 'to'
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({})
  const setError = (key: Key, msg: string | null) => setErrors((e) => ({ ...e, [key]: msg ?? undefined }))

  // Sinkron dari luar (URL, back/forward, reset).
  useEffect(() => setDraft((d) => ({ ...d, from: value.from ?? '' })), [value.from])
  useEffect(() => setDraft((d) => ({ ...d, to: value.to ?? '' })), [value.to])

  const label = { from: 'Dari tanggal', to: 'Sampai tanggal' }
  const handle = (key: Key, el: HTMLInputElement) => {
    if (el.validity?.badInput) return // sedang mengetik, belum lengkap
    const v = el.value
    setDraft((d) => ({ ...d, [key]: v }))
    if (v === '') {
      setError(key, null)
      onChange({ ...value, [key]: undefined })
      return
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) {
      setError(key, `${label[key]}: format tanggal tidak valid`)
      return
    }
    if (v < min || v > max) {
      setError(key, `${label[key]}: tanggal ${v} di luar rentang data (${min} s/d ${max})`)
      return
    }
    if (!isIsoDate(v)) {
      setError(key, `${label[key]}: format tanggal tidak valid`)
      return
    }
    const next = { ...value, [key]: v }
    if (next.from && next.to && next.from > next.to) {
      setError(key, key === 'from' ? `${label.from}: tanggal mulai tidak boleh setelah tanggal akhir` : `${label.to}: tanggal akhir tidak boleh sebelum tanggal mulai`)
      return
    }
    setError(key, null)
    onChange(next)
  }

  return (
    <Flex gap="3" align="flex-end" wrap="wrap">
      <Field.Root w="auto">
        <Field.Label>Dari tanggal</Field.Label>
        <Input type="date" size="sm" min={min} max={value.to ?? max} value={draft.from} aria-invalid={errors.from ? true : undefined} onChange={(e) => handle('from', e.target)} />
      </Field.Root>
      <Field.Root w="auto">
        <Field.Label>Sampai tanggal</Field.Label>
        <Input type="date" size="sm" min={value.from ?? min} max={max} value={draft.to} aria-invalid={errors.to ? true : undefined} onChange={(e) => handle('to', e.target)} />
      </Field.Root>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setErrors({})
          setDraft({ from: '', to: '' })
          onChange({})
        }}
      >
        Hapus rentang
      </Button>
      {(['from', 'to'] as const).map(
        (k) =>
          errors[k] && (
            <Text key={k} role="alert" color="fg.error" fontSize="sm" w="full">
              {errors[k]}
            </Text>
          ),
      )}
    </Flex>
  )
}
