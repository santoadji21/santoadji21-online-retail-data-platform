import { Button, Field, Flex, Input, Text } from '@chakra-ui/react'
import { useState } from 'react'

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

/**
 * Pemilih rentang tanggal sementara berbasis <input type="date"> bawaan browser.
 * Sengaja terisolasi dengan antarmuka sempit supaya bisa diganti desain pemilik nanti.
 * Entri tidak valid atau parsial tidak menyentuh store (onChange tidak dipanggil).
 */
export function DateRangePicker({ value, onChange, min, max }: DateRangePickerProps) {
  const [error, setError] = useState<string | null>(null)

  const handle = (key: 'from' | 'to', el: HTMLInputElement) => {
    if (el.validity?.badInput) return // sedang mengetik, belum lengkap
    const v = el.value
    if (v === '') {
      setError(null)
      onChange({ ...value, [key]: undefined })
      return
    }
    if (v < min || v > max) {
      setError(`Tanggal ${v} di luar rentang data (${min} s/d ${max})`)
      return
    }
    const next = { ...value, [key]: v }
    if (next.from && next.to && next.from > next.to) {
      setError('Tanggal mulai tidak boleh setelah tanggal akhir')
      return
    }
    setError(null)
    onChange(next)
  }

  return (
    <Flex gap="3" align="flex-end" wrap="wrap">
      <Field.Root w="auto">
        <Field.Label>Dari tanggal</Field.Label>
        <Input type="date" size="sm" min={min} max={value.to ?? max} value={value.from ?? ''} onChange={(e) => handle('from', e.target)} />
      </Field.Root>
      <Field.Root w="auto">
        <Field.Label>Sampai tanggal</Field.Label>
        <Input type="date" size="sm" min={value.from ?? min} max={max} value={value.to ?? ''} onChange={(e) => handle('to', e.target)} />
      </Field.Root>
      <Button size="sm" variant="outline" onClick={() => { setError(null); onChange({}) }}>
        Hapus rentang
      </Button>
      {error && (
        <Text role="alert" color="fg.error" fontSize="sm" w="full">
          {error}
        </Text>
      )}
    </Flex>
  )
}
