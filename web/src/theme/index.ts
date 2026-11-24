import { createSystem, defaultConfig, defineConfig } from '@chakra-ui/react'
import { fonts, radii, rawColors, semanticColors, shadows } from './tokens'

const config = defineConfig({
  theme: {
    tokens: { colors: rawColors, radii, shadows, fonts },
    semanticTokens: { colors: semanticColors },
  },
  globalCss: {
    body: { bg: 'bg.canvas', color: 'fg.default' },
  },
})

export const system = createSystem(defaultConfig, config)
