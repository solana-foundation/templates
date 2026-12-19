import { beforeEach, expect, test, vi } from 'vitest'

const state = vi.hoisted(() => ({
  toml: '',
  declared: '11111111111111111111111111111111',
  idl: { address: '11111111111111111111111111111112' },
  keyBytes: '[1,2,3,4]',
  writes: [] as [string, string][],
  commands: [] as string[],
  convert: vi.fn(),
}))
const existingId = '11111111111111111111111111111114'
const ids = {
  devnet: '11111111111111111111111111111112',
  testnet: '11111111111111111111111111111113',
  mainnet: '11111111111111111111111111111115',
}

vi.mock('fs', () => ({
  existsSync: () => true,
  mkdirSync: vi.fn(),
  readFileSync: (file: string) => {
    if (file.endsWith('lib.rs')) return `declare_id!("${state.declared}");`
    if (file.endsWith('Anchor.toml')) return state.toml
    if (file.endsWith('-keypair.json')) return state.keyBytes
    return JSON.stringify(state.idl)
  },
  writeFileSync: (file: string, value: string) => {
    state.writes.push([file, value])
    if (file.endsWith('Anchor.toml')) state.toml = value
    if (file.endsWith('lib.rs')) state.declared = value.match(/declare_id!\("([^"]+)"\)/)![1]
    if (file.endsWith('-keypair.json')) state.keyBytes = value
  },
}))
vi.mock('child_process', () => ({
  execSync: (command: string) => {
    state.commands.push(command)
    if (command.startsWith('solana-keygen pubkey ')) return '11111111111111111111111111111114'
    if (command === 'anchor build --arch v3') {
      state.idl = { address: state.declared }
      return ''
    }
    throw new Error(`Unexpected command: ${command}`)
  },
}))
vi.mock('codama', () => ({ createFromRoot: () => ({ getRoot: () => ({}) }) }))
vi.mock('@codama/nodes-from-anchor', () => ({ rootNodeFromAnchor: state.convert }))
vi.mock('@codama/renderers-js', () => ({ renderVisitor: () => ({}) }))
vi.mock('@codama/visitors-core', () => ({ visit: vi.fn() }))

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  state.declared = '11111111111111111111111111111111'
  state.idl = { address: ids.devnet }
  state.keyBytes = '[1,2,3,4]'
  state.writes.length = 0
  state.commands.length = 0
})

for (const order of ['selected-first', 'devnet-first']) {
  test.each([
    { provider: 'testnet', network: 'testnet' },
    { provider: 'mainnet', network: 'mainnet' },
    { provider: 'mainnet-beta', network: 'mainnet' },
  ] as const)(`Codama preserves the existing key on $provider (${order})`, async ({ provider, network }) => {
    const networks =
      order === 'selected-first' ? [network, ...Object.keys(ids).filter((n) => n !== network)] : Object.keys(ids)
    state.toml =
      networks.map((n) => `[programs.${n}]\nsolana_distributor = "${ids[n as keyof typeof ids]}"\n`).join('') +
      `[programs.localnet]\nsolana_distributor = "${ids.devnet}"\n` +
      `[provider]\ncluster = '${provider}' # selected network\nwallet = "test-only.json"\n`
    const originalKey = state.keyBytes
    const { default: generate } = await import('../anchor/codama.config')
    await generate()
    for (const [n, id] of Object.entries(ids)) {
      expect(state.toml).toContain(`[programs.${n}]\nsolana_distributor = "${n === network ? existingId : id}"`)
    }
    expect(state.toml).toContain(`[programs.localnet]\nsolana_distributor = "${existingId}"`)
    expect(state.keyBytes).toBe(originalKey)
    expect(state.writes.some(([file]) => file.endsWith('-keypair.json'))).toBe(false)
    expect(state.commands.some((command) => command.startsWith('solana-keygen new'))).toBe(false)
    expect(state.commands.filter((command) => command.startsWith('solana-keygen pubkey '))).toHaveLength(1)
    expect(state.commands).toContain('anchor build --arch v3')
    expect(state.convert).toHaveBeenLastCalledWith({ address: existingId })
    const browserIdl = state.writes.find(([file]) => file.replaceAll('\\', '/').endsWith('/src/lib/idl.json'))
    expect(JSON.parse(browserIdl![1])).toEqual({ address: existingId })
  })
}

test.each(['', 'cluster = "unsupported"'])(
  'invalid provider configuration stops before key or ID changes: %s',
  async (entry) => {
    state.toml = `[programs.devnet]\nsolana_distributor = "${ids.devnet}"\n[provider]\n${entry}\n`
    const { default: generate } = await import('../anchor/codama.config')
    await expect(generate()).rejects.toThrow(/network|cluster/i)
    expect(state.commands).toHaveLength(0)
    expect(state.writes).toHaveLength(0)
    expect(state.keyBytes).toBe('[1,2,3,4]')
  },
)
