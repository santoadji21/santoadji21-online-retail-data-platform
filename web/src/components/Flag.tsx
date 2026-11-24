import { useState } from 'react'
import { countryIso } from '../lib/countries'

/** Bendera kecil dari flagcdn; tidak merender apa pun bila negara tanpa kode ISO atau gambar gagal dimuat. */
export function Flag({ country, size = 20 }: { country: string; size?: number }) {
  const [failed, setFailed] = useState(false)
  const iso = countryIso(country)
  if (!iso || failed) return null
  return (
    <img
      src={`https://flagcdn.com/w40/${iso}.png`}
      alt=""
      width={size}
      height={Math.round(size * 0.75)}
      style={{ borderRadius: 2, flexShrink: 0 }}
      onError={() => setFailed(true)}
    />
  )
}
