import type { ThemeConfig } from '@solana/ui-theme'

// This file is the whole look of the app. `pnpm dev` regenerates generated/ whenever it changes.

const theme = {
  name: 'Confidential Chat',
  configVersion: 1,
  modes: { available: ['light', 'dark'], default: 'system' },

  color: {
    neutral: { tint: 0.08 },
    brand: { color: '#7745FF' },
    primary: 'neutral',
  },

  fonts: {
    text: 'inter',
    display: 'text',
    mono: 'geist-mono',
  },

  icons: { style: 'line' },
  radius: 'round',
  motion: 'balanced',
} satisfies ThemeConfig

export default theme
