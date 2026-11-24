import { Button, Field, Flex, Input, Stack, Switch, Tag, Text } from '@chakra-ui/react'
import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { addCountriesDetailed } from '../lib/countries'
import { GRAIN_LABEL, GRAINS } from '../lib/url'
import { useFiltersStore } from '../state/filters'
import { DateRangePicker } from './DateRangePicker'

export const DATA_FROM = '2009-12-01'
export const DATA_TO = '2011-12-09'

interface Props {
  /** Batas rentang data; jatuh ke konstanta bila KPI belum dimuat. */
  min?: string
  max?: string
}

export function FilterBar({ min = DATA_FROM, max = DATA_TO }: Props) {
  const { from, to, grain, countries, compareLastYear, set, reset } = useFiltersStore(
    useShallow((s) => ({ from: s.from, to: s.to, grain: s.grain, countries: s.countries, compareLastYear: s.compareLastYear, set: s.set, reset: s.reset })),
  )
  const [draft, setDraft] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [resetCount, setResetCount] = useState(0)

  const commit = (text: string) => {
    setDraft('')
    const { list: next, tooLong } = addCountriesDetailed(countries, text)
    if (tooLong) setNotice('Nama negara lebih dari 60 karakter diabaikan.') // dibersihkan pada edit berikutnya
    if (next.length !== countries.length) set({ countries: next })
  }

  return (
    <Stack gap="4" p="4" borderWidth="1px" borderRadius="md">
      <Flex gap="6" wrap="wrap" align="flex-end">
        <Stack gap="1">
          <Text fontSize="sm" fontWeight="medium" id="grain-label">Granularitas</Text>
          <Flex role="group" aria-labelledby="grain-label" gap="1" wrap="wrap">
            {GRAINS.map((g) => (
              <Button key={g} size="sm" variant={g === grain ? 'solid' : 'outline'} aria-pressed={g === grain} onClick={() => set({ grain: g })}>
                {GRAIN_LABEL[g]}
              </Button>
            ))}
          </Flex>
        </Stack>
        <Stack gap="1">
          <Switch.Root checked={compareLastYear} onCheckedChange={(e) => set({ compareLastYear: e.checked })}>
            <Switch.HiddenInput />
            <Switch.Control />
            <Switch.Label>Bandingkan tahun lalu</Switch.Label>
          </Switch.Root>
          <Text fontSize="xs" color="fg.muted">Perbandingan tahun lalu memakai geseran 364 hari (kalender retail).</Text>
        </Stack>
      </Flex>

      <DateRangePicker key={resetCount} value={{ from, to }} onChange={(r) => set({ from: r.from, to: r.to })} min={min} max={max} />

      <Stack gap="2">
        <Field.Root maxW="sm">
          <Field.Label>Negara</Field.Label>
          <Input
            size="sm"
            value={draft}
            placeholder="Ketik nama negara (mis. France), tekan Enter"
            onChange={(e) => {
              setNotice(null)
              setDraft(e.target.value)
            }}
            onBlur={() => commit(draft)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                commit(draft)
              }
            }}
          />
          {notice && (
            <Text role="alert" color="fg.error" fontSize="sm">
              {notice}
            </Text>
          )}
          <Field.HelperText>Nama harus sama dengan data; negara tak dikenal menghasilkan data kosong.</Field.HelperText>
        </Field.Root>
        <Flex gap="2" wrap="wrap">
          {countries.map((c) => (
            <Tag.Root key={c}>
              <Tag.Label>{c}</Tag.Label>
              <Tag.EndElement>
                <Tag.CloseTrigger aria-label={`Hapus ${c}`} onClick={() => set({ countries: countries.filter((x) => x !== c) })} />
              </Tag.EndElement>
            </Tag.Root>
          ))}
        </Flex>
      </Stack>

      <Button size="sm" variant="ghost" alignSelf="flex-start" onClick={() => {
          reset()
          setResetCount((n) => n + 1)
        }}>
        Atur ulang filter
      </Button>
    </Stack>
  )
}
