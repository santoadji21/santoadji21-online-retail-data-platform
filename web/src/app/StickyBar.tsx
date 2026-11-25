import { Box } from '@chakra-ui/react'
import type { ReactNode } from 'react'

/**
 * Bilah filter yang menempel tepat di bawah header (tinggi header dibaca dari `--header-h`, diatur Layout).
 * Latar kaca (kanvas semi-transparan + blur) menyamarkan konten yang bergulir di bawahnya; z-index di bawah header, di atas kartu.
 */
export function StickyBar({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <Box
      data-testid={testId}
      position="sticky"
      zIndex="1100"
      bg="bg.canvas/55"
      backdropFilter="blur(16px) saturate(1.5)"
      mx="-6"
      px="6"
      py="2.5"
      borderBottomWidth="1px"
      borderColor="border.subtle"
      style={{ top: 'calc(var(--header-h, 72px) - 1px)' }}
    >
      {children}
    </Box>
  )
}
