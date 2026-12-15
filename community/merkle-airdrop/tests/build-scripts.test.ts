import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

test('CI builds once before program tests and client generation', () => {
  expect(scripts.ci).toBe(
    'npm run anchor-test && npm run codama:js && npm run build && npm run lint && npm run format:check && npm test',
  )
  expect(scripts['anchor-test']).toBe('npm run anchor-build && cd anchor && cargo test --locked')
  expect(scripts['codama:js']).toBe('cd anchor && npx ts-node codama.config.ts')
})

test('fresh builds create the deployment directory without replacing a key', () => {
  expect(scripts['anchor-build']).toBe(
    "node -e \"require('node:fs').mkdirSync('anchor/target/deploy', { recursive: true })\" && cd anchor && anchor build --ignore-keys --arch v3",
  )
  expect(scripts['codama:generate']).toBe('npm run anchor-build && npm run codama:js')
})
