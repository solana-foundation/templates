import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lamports } from '@solana/kit'
import type { AppState } from '../src/view'
import type { SolanaWallet, WalletState } from '../src/wallet-store'

const app = vi.hoisted(() => ({
  state: { connected: null, status: 'disconnected', wallets: [] } as WalletState,
  listener: null as ((state: WalletState) => void) | null,
  handlers: {} as Record<string, () => void>,
  render: vi.fn<(state: AppState) => void>(),
  read: vi.fn<typeof import('../src/balance').readBalance>(),
  send: vi.fn<typeof import('../src/wallet-actions').sendMemo>(),
  confirm: vi.fn<typeof import('../src/confirmation').confirmTransaction>(),
  sign: vi.fn<typeof import('../src/wallet-actions').signMessage>(),
  airdrop: vi.fn(),
}))
vi.mock('../src/wallet-store', () => ({
  createWalletStore: () => ({
    getState: () => app.state,
    subscribe: (listener: (state: WalletState) => void) => {
      app.listener = listener
      return () => undefined
    },
    connect: vi.fn(),
    disconnect: vi.fn(),
  }),
}))
vi.mock('../src/balance', () => ({ readBalance: app.read }))
vi.mock('../src/confirmation', () => ({ confirmTransaction: app.confirm }))
vi.mock('../src/rpc', () => ({ client: { airdrop: app.airdrop } }))
vi.mock('../src/wallet-actions', () => ({ sendMemo: app.send, signMessage: app.sign }))
vi.mock('../src/register-mwa', () => ({ registerMobileWalletAdapter: vi.fn() }))
vi.mock('../src/register-seeker-connect', () => ({ registerSeekerConnectWallet: vi.fn() }))
vi.mock('@solana-mobile/seeker-connect-wallet-standard', () => ({ SeekerConnectWalletName: 'Seeker' }))
vi.mock('../src/view', () => ({
  render: app.render,
  IDLE: { error: null, isRunning: false, result: null },
  elements: Object.fromEntries(
    [
      'walletList',
      'seekerConnect',
      'disconnect',
      'airdrop',
      'signMessage',
      'sendMemo',
      'sendMemoInput',
      'signMessageInput',
    ].map((name) => [
      name,
      {
        value: 'test memo',
        addEventListener: vi.fn((event: string, handler: () => void) => {
          if (event === 'click') app.handlers[name] = handler
        }),
      },
    ]),
  ),
}))

function connection() {
  const account = {
    address: '11111111111111111111111111111112',
    publicKey: new Uint8Array(32),
    chains: ['solana:devnet'] as const,
    features: [] as const,
  }
  const wallet: SolanaWallet = {
    name: 'Test Wallet',
    version: '1.0.0',
    icon: 'data:image/png;base64,',
    chains: ['solana:devnet'],
    accounts: [account],
    features: { 'standard:connect': { version: '1.0.0', connect: async () => ({ accounts: [account] }) } },
  }
  return { account, wallet }
}

function emit(connected: WalletState['connected']) {
  app.state = {
    connected,
    status: connected ? 'connected' : 'disconnected',
    wallets: connected ? [connected.wallet] : [],
  }
  app.listener?.(app.state)
}

function displayed() {
  const last = app.render.mock.lastCall
  if (!last) throw new Error('No render')
  return last[0]
}

beforeEach(async () => {
  vi.resetModules()
  vi.useFakeTimers()
  app.state = { connected: null, status: 'disconnected', wallets: [] }
  app.listener = null
  app.handlers = {}
  app.render.mockReset()
  app.read.mockReset().mockResolvedValue(lamports(100n))
  app.send.mockReset().mockResolvedValue('memo-signature')
  app.confirm.mockReset().mockResolvedValue(123n)
  app.sign.mockReset().mockResolvedValue('message-signature')
  app.airdrop.mockReset().mockResolvedValue('airdrop-signature')
  await import('../src/main')
})
afterEach(() => {
  emit(null)
  vi.useRealTimers()
})

describe('event-driven balance reads', () => {
  it('reads only once on connection and does not repeat while idle', async () => {
    emit(connection())
    await vi.advanceTimersByTimeAsync(300_000)
    expect(app.read).toHaveBeenCalledTimes(1)
    expect(displayed().balance).toEqual({ error: null, lamports: 100n })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('ignores a new account object with the same wallet and address', async () => {
    const current = connection()
    emit(current)
    await vi.advanceTimersByTimeAsync(0)
    emit({ ...current, account: { ...current.account } })
    expect(app.read).toHaveBeenCalledTimes(1)
    expect(displayed().balance.lamports).toBe(100n)
  })

  it('reads the new account and ignores a late response from the previous one', async () => {
    let complete!: (value: ReturnType<typeof lamports>) => void
    app.read.mockImplementationOnce(() => new Promise((resolve) => (complete = resolve)))
    app.read.mockResolvedValueOnce(lamports(200n))
    const current = connection()
    emit(current)
    emit({ ...current, account: { ...current.account, address: '11111111111111111111111111111113' } })
    await vi.advanceTimersByTimeAsync(0)
    complete(lamports(999n))
    await vi.advanceTimersByTimeAsync(0)
    expect(app.read).toHaveBeenCalledTimes(2)
    expect(app.read.mock.calls[0][0].abortSignal.aborted).toBe(true)
    expect(displayed().balance.lamports).toBe(200n)
  })

  it('reads once when another wallet connects with the same address', async () => {
    const current = connection()
    emit(current)
    await vi.advanceTimersByTimeAsync(0)
    emit({ ...current, wallet: { ...current.wallet, name: 'Another Wallet' } })
    await vi.advanceTimersByTimeAsync(0)
    expect(app.read).toHaveBeenCalledTimes(2)
  })

  it('cancels on disconnect and reads once again on reconnect', async () => {
    const current = connection()
    emit(current)
    emit(null)
    expect(app.read.mock.calls[0][0].abortSignal.aborted).toBe(true)
    emit(current)
    await vi.advanceTimersByTimeAsync(0)
    expect(app.read).toHaveBeenCalledTimes(2)
  })

  it.each(['sendMemo', 'airdrop'])('refreshes once after successful %s', async (action) => {
    emit(connection())
    await vi.advanceTimersByTimeAsync(0)
    app.read.mockResolvedValueOnce(lamports(90n))
    app.handlers[action]()
    await vi.advanceTimersByTimeAsync(300_000)
    expect(app.read).toHaveBeenCalledTimes(2)
    expect(displayed().balance.lamports).toBe(90n)
  })

  it('prevents a lagging RPC from showing zero after a confirmed airdrop', async () => {
    app.read.mockImplementation(async ({ minContextSlot }) => lamports(minContextSlot === 456n ? 1_000_000_000n : 0n))
    app.confirm.mockResolvedValueOnce(456n)
    emit(connection())
    await vi.advanceTimersByTimeAsync(0)
    expect(displayed().balance.lamports).toBe(0n)

    app.handlers.airdrop()
    await vi.advanceTimersByTimeAsync(300_000)
    expect(displayed().balance.lamports).toBe(1_000_000_000n)
    expect(app.confirm).toHaveBeenCalledWith('airdrop-signature', expect.any(AbortSignal))
    expect(app.read).toHaveBeenCalledTimes(2)
    expect(app.airdrop).toHaveBeenCalledTimes(1)
  })

  it('does not refresh without an airdrop signature', async () => {
    app.airdrop.mockResolvedValueOnce(undefined)
    emit(connection())
    app.handlers.airdrop()
    await vi.advanceTimersByTimeAsync(0)
    expect(displayed().actions.airdrop.error).toContain('No airdrop signature')
    expect(app.confirm).not.toHaveBeenCalled()
    expect(app.read).toHaveBeenCalledTimes(1)
  })

  it('keeps the airdrop signature without retrying when the slot lookup fails', async () => {
    app.confirm.mockRejectedValueOnce(new Error('HTTP 429'))
    emit(connection())
    app.handlers.airdrop()
    await vi.advanceTimersByTimeAsync(300_000)
    expect(displayed().actions.airdrop).toMatchObject({ result: 'airdrop-signature', isRunning: false })
    expect(displayed().actions.airdrop.error).toContain('HTTP 429')
    expect(app.airdrop).toHaveBeenCalledTimes(1)
    expect(app.read).toHaveBeenCalledTimes(1)
  })

  it('invalidates a pending memo even when the wallet restores the original account object', async () => {
    const current = connection()
    emit(current)
    app.handlers.sendMemo()
    const isCurrent = app.send.mock.lastCall?.[2]
    expect(isCurrent?.()).toBe(true)
    emit({ ...current, account: { ...current.account, address: '11111111111111111111111111111113' } })
    emit(current)
    expect(isCurrent?.()).toBe(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(app.confirm).not.toHaveBeenCalled()
  })

  it('does not refresh while a memo transaction is still pending', async () => {
    let confirm!: (value: string) => void
    app.send.mockImplementationOnce(() => new Promise((resolve) => (confirm = resolve)))
    emit(connection())
    await vi.advanceTimersByTimeAsync(0)
    app.handlers.sendMemo()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(app.read).toHaveBeenCalledTimes(1)
    confirm('memo-signature')
    await vi.advanceTimersByTimeAsync(0)
    expect(app.read).toHaveBeenCalledTimes(2)
  })

  it('waits beyond wallet submission and reads once at the confirmed slot', async () => {
    let confirm!: (slot: bigint) => void
    app.confirm.mockImplementationOnce(() => new Promise((resolve) => (confirm = resolve)))
    emit(connection())
    await vi.advanceTimersByTimeAsync(0)
    app.handlers.sendMemo()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(app.confirm).toHaveBeenCalledTimes(1)
    expect(app.read).toHaveBeenCalledTimes(1)
    expect(displayed().actions['send-memo']).toMatchObject({ result: 'memo-signature', isRunning: true })
    confirm(456n)
    await vi.advanceTimersByTimeAsync(300_000)
    expect(app.read).toHaveBeenCalledTimes(2)
    expect(app.read.mock.calls[1][0].minContextSlot).toBe(456n)
    expect(app.send).toHaveBeenCalledTimes(1)
  })

  it('keeps tracking a submitted memo when the same wallet republishes the same address', async () => {
    let confirm!: (slot: bigint) => void
    app.confirm.mockImplementationOnce(() => new Promise((resolve) => (confirm = resolve)))
    const current = connection()
    emit(current)
    await vi.advanceTimersByTimeAsync(0)
    app.handlers.sendMemo()
    await vi.advanceTimersByTimeAsync(0)

    const account = { ...current.account }
    emit({ ...current, account })
    expect(displayed().wallet.connected?.account).toBe(account)
    expect(app.confirm.mock.calls[0][1].aborted).toBe(false)
    expect(displayed().actions['send-memo']).toMatchObject({ result: 'memo-signature', isRunning: true })
    expect(app.read).toHaveBeenCalledTimes(1)

    confirm(456n)
    await vi.advanceTimersByTimeAsync(0)
    expect(displayed().actions['send-memo']).toMatchObject({ result: 'memo-signature', isRunning: false })
    expect(app.read).toHaveBeenCalledTimes(2)
    expect(app.read.mock.calls[1][0].minContextSlot).toBe(456n)
    expect(app.send).toHaveBeenCalledTimes(1)
  })

  it('preserves the submitted signature on confirmation failure without reading or resending', async () => {
    app.confirm.mockRejectedValueOnce(new Error('Confirmation timed out'))
    emit(connection())
    await vi.advanceTimersByTimeAsync(0)
    app.handlers.sendMemo()
    await vi.advanceTimersByTimeAsync(300_000)
    expect(displayed().actions['send-memo']).toMatchObject({ result: 'memo-signature', isRunning: false })
    expect(displayed().actions['send-memo'].error).toContain('Check its signature before sending again')
    expect(app.read).toHaveBeenCalledTimes(1)
    expect(app.send).toHaveBeenCalledTimes(1)
  })

  it('cancels confirmation on an account change and ignores its late result', async () => {
    let confirm!: (slot: bigint) => void
    app.confirm.mockImplementationOnce(() => new Promise((resolve) => (confirm = resolve)))
    const current = connection()
    emit(current)
    await vi.advanceTimersByTimeAsync(0)
    app.handlers.sendMemo()
    await vi.advanceTimersByTimeAsync(0)
    const signal = app.confirm.mock.calls[0][1]
    emit({ ...current, account: { ...current.account, address: '11111111111111111111111111111113' } })
    expect(signal.aborted).toBe(true)
    confirm(456n)
    await vi.advanceTimersByTimeAsync(0)
    expect(app.read).toHaveBeenCalledTimes(2)
    expect(displayed().actions['send-memo'].result).toBeNull()
  })

  it('does not read the balance after message signing or rejected transactions', async () => {
    emit(connection())
    await vi.advanceTimersByTimeAsync(0)
    app.handlers.signMessage()
    await vi.advanceTimersByTimeAsync(0)
    app.send.mockRejectedValueOnce(new Error('Rejected by user'))
    app.handlers.sendMemo()
    await vi.advanceTimersByTimeAsync(0)
    expect(app.read).toHaveBeenCalledTimes(1)
  })

  it('does not refresh a new account when an older account transaction completes', async () => {
    let confirm!: (value: string) => void
    app.send.mockImplementationOnce(() => new Promise((resolve) => (confirm = resolve)))
    const current = connection()
    emit(current)
    await vi.advanceTimersByTimeAsync(0)
    app.handlers.sendMemo()
    emit({ ...current, account: { ...current.account, address: '11111111111111111111111111111113' } })
    await vi.advanceTimersByTimeAsync(0)
    confirm('old-account-signature')
    await vi.advanceTimersByTimeAsync(0)
    expect(app.read).toHaveBeenCalledTimes(2)
    expect(displayed().actions['send-memo'].result).toBeNull()
  })

  it('does not turn a successful transaction into a failure when its balance refresh fails', async () => {
    emit(connection())
    await vi.advanceTimersByTimeAsync(0)
    app.read.mockRejectedValueOnce(new Error('HTTP 429'))
    app.handlers.sendMemo()
    await vi.advanceTimersByTimeAsync(300_000)
    expect(displayed().actions['send-memo']).toMatchObject({ result: 'memo-signature', error: null })
    expect(displayed().balance).toEqual({ error: 'HTTP 429', lamports: 100n })
    expect(app.read).toHaveBeenCalledTimes(2)
  })

  it('shows a failed initial read without retrying automatically', async () => {
    app.read.mockRejectedValueOnce(new Error('Failed to fetch'))
    emit(connection())
    await vi.advanceTimersByTimeAsync(300_000)
    expect(displayed().balance.error).toBe('Failed to fetch')
    expect(app.read).toHaveBeenCalledTimes(1)
  })
})
