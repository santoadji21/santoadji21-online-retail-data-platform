import { Box, chakra, Popover } from '@chakra-ui/react'
import { useState } from 'react'
import { useLocale, useT } from '../i18n'
import { fmtRange } from './datepicker/format'
import { PickerBody, type Range } from './datepicker/PickerBody'

export interface RetailDatePickerProps {
  value: { from?: string; to?: string }
  onApply: (r: Range) => void
  min: string
  max: string
}

function CalendarIcon() {
  return (
    <svg aria-hidden width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="3" width="12" height="11" rx="2" />
      <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" />
    </svg>
  )
}

/** Pemilih rentang kalender ritel (desain pemilik): popover dengan dua panel bulan, mode minggu, tampilan tahunan. */
export function RetailDatePicker({ value, onApply, min, max }: RetailDatePickerProps) {
  const t = useT()
  const lang = useLocale()
  const [open, setOpen] = useState(false)
  const isSet = value.from !== undefined || value.to !== undefined
  const initial: Range = { from: value.from ?? min, to: value.to ?? max }
  const text = isSet ? fmtRange(lang, initial.from, initial.to) : t('datepicker.triggerAll')

  return (
    <Popover.Root open={open} onOpenChange={(e) => setOpen(e.open)} modal positioning={{ placement: 'bottom-start', overflowPadding: 16 }}>
      <Popover.Trigger asChild>
        <chakra.button type="button" display="flex" alignItems="center" gap="2" px="3" h="9" maxW="100%" bg="bg.panel" borderRadius="chip" boxShadow="soft" fontSize="13px" cursor="pointer" aria-label={t('datepicker.triggerLabel', { range: text })} _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '1px' }}>
          <CalendarIcon />
          <Box as="span" truncate>{text}</Box>
        </chakra.button>
      </Popover.Trigger>
      {open && (
      <Popover.Positioner>
        <Popover.Content aria-label={t('datepicker.dialog')} w="min(800px, calc(100vw - 32px))" maxH="min(calc(100dvh - 24px), var(--available-height))" overflowY="auto" p="0" bg="bg.panel" color="fg.default" borderWidth="1px" borderColor="border.subtle" borderRadius="card" boxShadow="pop">
          <PickerBody initial={initial} min={min} max={max} onCancel={() => setOpen(false)} onApply={(r) => { onApply(r); setOpen(false) }} />
        </Popover.Content>
      </Popover.Positioner>
      )}
    </Popover.Root>
  )
}
