import { Box } from '@chakra-ui/react'
import { useState } from 'react'
import { countryIso } from '../lib/countries'

/**
 * Bendera kecil dari flagcdn. Negara tanpa bendera tunggal (Channel Islands, West Indies, Unspecified)
 * atau gambar yang gagal dimuat mendapat penanda globe netral berukuran sama, supaya baris tetap sejajar.
 */
export function Flag({ country, size = 20 }: { country: string; size?: number }) {
  const [failed, setFailed] = useState(false)
  const iso = countryIso(country)
  const h = Math.round(size * 0.75)
  if (!iso || failed) {
    return (
      <Box
        as="span"
        data-flag="none"
        aria-hidden
        display="inline-flex"
        alignItems="center"
        justifyContent="center"
        flexShrink={0}
        bg="bg.subtle"
        color="fg.muted"
        borderRadius="2px"
        style={{ width: size, height: h }}
      >
        <svg width={h - 4} height={h - 4} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
        </svg>
      </Box>
    )
  }
  return (
    <img
      src={`https://flagcdn.com/w40/${iso}.png`}
      alt=""
      width={size}
      height={h}
      style={{ borderRadius: 2, flexShrink: 0 }}
      onError={() => setFailed(true)}
    />
  )
}
