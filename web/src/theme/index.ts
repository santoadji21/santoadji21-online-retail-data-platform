import { createSystem, defaultConfig, defineConfig } from '@chakra-ui/react'
import { fonts, radii, rawColors, semanticColors, shadows } from './tokens'

const config = defineConfig({
  theme: {
    tokens: { colors: rawColors, radii, shadows, fonts },
    semanticTokens: { colors: semanticColors },
    keyframes: {
      statusPulse: {
        '0%': { transform: 'scale(1)', opacity: '0.55' },
        '70%, 100%': { transform: 'scale(2.6)', opacity: '0' },
      },
    },
  },
  globalCss: {
    body: { bg: 'bg.canvas', color: 'fg.default' },
    // Semua kontrol yang bisa diklik memakai kursor tangan; yang nonaktif memakai not-allowed.
    'button, [role="button"], [role="tab"], [role="switch"], [role="option"], [role="combobox"], summary, select, label[for], input[type="checkbox"], input[type="radio"]': {
      cursor: 'pointer',
    },
    // Titik status berdenyut: cincin tipis yang membesar dan memudar (hanya transform dan opacity).
    '[data-pulse="true"]': { position: 'relative' },
    '[data-pulse="true"]::after': {
      content: '""',
      position: 'absolute',
      inset: '0',
      borderRadius: '9999px',
      background: 'currentColor',
      animation: 'statusPulse 2s ease-out infinite',
      pointerEvents: 'none',
      '@media (prefers-reduced-motion: reduce)': { animation: 'none', opacity: '0' },
    },
    'button:disabled, [role="button"][aria-disabled="true"], [aria-disabled="true"], input:disabled, select:disabled': {
      cursor: 'not-allowed',
    },
  },
})

export const system = createSystem(defaultConfig, config)
