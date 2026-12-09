import { Flex } from '@chakra-ui/react'

/** Ikon tren naik/turun dalam lencana bulat berlatar token delta; datar untuk nol. Dekoratif (teks di sebelahnya membawa arti). */
export function TrendIcon({ dir, size = 28 }: { dir: 'up' | 'down' | 'flat'; size?: number }) {
  const bg = dir === 'up' ? 'delta.up.bg' : dir === 'down' ? 'delta.down.bg' : 'bg.subtle'
  const fg = dir === 'up' ? 'delta.up.fg' : dir === 'down' ? 'delta.down.fg' : 'fg.muted'
  return (
    <Flex data-trend={dir} aria-hidden="true" flexShrink={0} align="center" justify="center" borderRadius="full" bg={bg} color={fg} borderWidth="1px" borderColor={fg} style={{ width: size, height: size }}>
      <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 16 16" fill="none">
        {dir === 'up' && <path d="M2 11.5 6 7.5l2.75 2.75L14 5m0 0h-3.5M14 5v3.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />}
        {dir === 'down' && <path d="M2 4.5 6 8.5l2.75-2.75L14 11m0 0h-3.5M14 11V7.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />}
        {dir === 'flat' && <path d="M3 8h10" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />}
      </svg>
    </Flex>
  )
}

export const dirOf = (amount: string): 'up' | 'down' | 'flat' => {
  const v = Number(amount)
  return v > 0 ? 'up' : v < 0 ? 'down' : 'flat'
}
