import { chakra } from '@chakra-ui/react'
import { useEffect, useRef, useState } from 'react'
import { useT } from '../../i18n'

const Btn = chakra('button')

/** Tombol salin: label ikut bahasa, berubah jadi "Tersalin" sebentar; gagal menyalin tidak melempar galat. */
export function CopyButton({ text }: { text: string }) {
  const t = useT()
  const [done, setDone] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setDone(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setDone(false), 1500)
    } catch {
      /* clipboard bisa diblokir; tidak ada yang perlu dilaporkan */
    }
  }
  return (
    <Btn
      type="button"
      onClick={copy}
      aria-label={done ? t('docs.copied') : t('docs.copy')}
      title={done ? t('docs.copied') : t('docs.copy')}
      w="8"
      h="8"
      display="inline-flex"
      alignItems="center"
      justifyContent="center"
      borderRadius="chip"
      color={done ? 'code.string' : 'fg.muted'}
      cursor="pointer"
      _hover={{ bg: 'bg.subtle', color: 'fg.default' }}
      _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '1px' }}
    >
      {done ? (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-6.5" /></svg>
      ) : (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" /><path d="M10.5 5.5V4a1.5 1.5 0 00-1.5-1.5H4A1.5 1.5 0 002.5 4v5A1.5 1.5 0 004 10.5h1.5" /></svg>
      )}
    </Btn>
  )
}
