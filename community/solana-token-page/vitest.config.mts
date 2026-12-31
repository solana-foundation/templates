import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const root = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  resolve: {
    alias: {
      '@': root,
      // `server-only` throws outside a React Server build, which is its job. Tests run the server code directly.
      'server-only': `${root}tests/server-only-stub.ts`,
    },
  },
  oxc: { jsx: { runtime: 'automatic' } },
  test: { include: ['tests/**/*.test.{ts,tsx}'] },
})
