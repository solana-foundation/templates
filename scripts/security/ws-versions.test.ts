import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'

type Dependency = { specifier: string; version: string }
type Snapshot = { dependencies?: Record<string, string>; optionalDependencies?: Record<string, string> }
type Lockfile = {
  overrides: Record<string, string>
  importers: Record<string, Record<string, Record<string, Dependency>>>
  packages: Record<string, unknown>
  snapshots: Record<string, Snapshot>
}

const root = new URL('../../', import.meta.url)
const workspace = parse(readFileSync(new URL('pnpm-workspace.yaml', root), 'utf8')) as {
  overrides: Record<string, string>
}
const lock = parse(readFileSync(new URL('pnpm-lock.yaml', root), 'utf8')) as Lockfile
const patched = new Map([
  [5, [2, 8]],
  [6, [2, 7]],
  [7, [5, 14]],
  [8, [23, 0]],
])

function assertPatched(version: string) {
  const [major, minor, patch] = version.split('.').map(Number)
  const minimum = patched.get(major)
  assert.ok(minimum, `Review unsupported ws major ${version}`)
  assert.ok(minor > minimum[0] || (minor === minimum[0] && patch >= minimum[1]), `Vulnerable ws ${version}`)
}

test('WebSocket security overrides preserve the supported major versions', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(workspace.overrides).filter(([key]) => key.startsWith('ws@'))), {
    'ws@>=6.0.0 <6.2.7': '6.2.7',
    'ws@>=7.0.0 <7.5.14': '7.5.14',
    'ws@>=8.0.0 <8.23.0': '8.23.0',
  })
  assert.deepEqual(lock.overrides, workspace.overrides)
})

test('the lockfile contains no ws version affected by GHSA-37g9-w4hg-h9qr', () => {
  const entries = Object.keys(lock.packages).filter((key) => key.startsWith('ws@'))
  assert.ok(entries.length > 0)
  for (const key of entries) assertPatched(key.slice(3))
})

test('every workspace dependency resolves and every reachable ws version is patched', () => {
  const seen = new Set<string>()
  function visit(name: string, version: string) {
    if (version.startsWith('link:')) return
    const key = [`${name}@${version}`, version].find((candidate) => lock.snapshots[candidate])
    assert.ok(key, `Missing dependency ${name}@${version} in ${fileURLToPath(root)}`)
    if (seen.has(key)) return
    seen.add(key)
    const packageKey = key.split('(')[0]
    assert.ok(lock.packages[packageKey], `Missing package ${packageKey}`)
    if (packageKey.startsWith('ws@')) assertPatched(packageKey.slice(3))
    const snapshot = lock.snapshots[key]
    for (const [child, ref] of Object.entries({ ...snapshot.dependencies, ...snapshot.optionalDependencies })) {
      visit(child, ref)
    }
  }
  for (const importer of Object.values(lock.importers)) {
    for (const group of ['dependencies', 'devDependencies', 'optionalDependencies']) {
      for (const [name, entry] of Object.entries(importer[group] ?? {})) visit(name, entry.version)
    }
  }
})
