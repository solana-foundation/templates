import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'
import ui from '@solana/eslint-plugin-ui'

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // Solana UI's rules: icons, borders and colors come from the design system.
  ui.configs.recommended,
  {
    // The theme config holds the brand color.
    files: ['theme.config.ts'],
    rules: { 'ui/no-raw-colors': 'off' },
  },
  globalIgnores(['.next/**', 'generated/**', 'next-env.d.ts']),
])
