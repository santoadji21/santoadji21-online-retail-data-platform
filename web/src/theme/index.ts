import { createSystem, defaultConfig, defineConfig } from '@chakra-ui/react'
import { fonts, radii, rawColors, semanticColors, shadows } from './tokens'

const config = defineConfig({
  theme: {
    tokens: { colors: rawColors, radii, shadows, fonts },
    semanticTokens: { colors: semanticColors },
  },
  globalCss: {
    body: { bg: 'bg.canvas', color: 'fg.default' },
    // Semua kontrol yang bisa diklik memakai kursor tangan; yang nonaktif memakai not-allowed.
    'button, [role="button"], [role="tab"], [role="switch"], [role="option"], [role="combobox"], summary, select, label[for], input[type="checkbox"], input[type="radio"]': {
      cursor: 'pointer',
    },
    'button:disabled, [role="button"][aria-disabled="true"], [aria-disabled="true"], input:disabled, select:disabled': {
      cursor: 'not-allowed',
    },
  },
})

export const system = createSystem(defaultConfig, config)
