import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { address, lamports, type Lamports } from '@solana/kit'

const rpc = vi.hoisted(() => ({ getBalance: vi.fn(), read: vi.fn(), subscribe: vi.fn() }))
vi.mock('../src/rpc', () => ({
  client: {
    rpc: { getBalance: rpc.getBalance },
    rpcSubscriptions: { accountNotifications: rpc.subscribe },
  },
}))
import { readBalance } from '../src/balance'

const account = address('11111111111111111111111111111112')
beforeEach(() => {
  vi.useFakeTimers()
  rpc.read.mockReset().mockResolvedValue({ value: lamports(100n) })
  rpc.getBalance.mockReset().mockReturnValue({ send: rpc.read })
  rpc.subscribe.mockReset()
})
afterEach(() => vi.useRealTimers())

describe('one-shot balance reads', () => {
  it('reads once with confirmed commitment and never polls or subscribes', async () => {
    const controller = new AbortController()
    expect(await readBalance({ address: account, abortSignal: controller.signal })).toBe(100n)
    expect(rpc.getBalance).toHaveBeenCalledWith(account, { commitment: 'confirmed' })
    expect(rpc.read).toHaveBeenCalledWith({ abortSignal: controller.signal })
    await vi.advanceTimersByTimeAsync(300_000)
    expect(rpc.read).toHaveBeenCalledTimes(1)
    expect(rpc.subscribe).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('handles a zero balance', async () => {
    rpc.read.mockResolvedValueOnce({ value: lamports(0n) })
    expect(await readBalance({ address: account, abortSignal: new AbortController().signal })).toBe(0n)
  })

  it('requires a snapshot at least as recent as the confirmed transaction', async () => {
    await readBalance({ address: account, abortSignal: new AbortController().signal, minContextSlot: 456n })
    expect(rpc.getBalance).toHaveBeenCalledWith(account, { commitment: 'confirmed', minContextSlot: 456n })
    expect(rpc.read).toHaveBeenCalledTimes(1)
  })

  it.each(['HTTP error (429)', 'Failed to fetch'])('reports %s without automatic retries', async (message) => {
    rpc.read.mockRejectedValueOnce(new Error(message))
    await expect(readBalance({ address: account, abortSignal: new AbortController().signal })).rejects.toThrow(message)
    await vi.advanceTimersByTimeAsync(300_000)
    expect(rpc.read).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not start a read for an already disconnected account', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(readBalance({ address: account, abortSignal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    })
    expect(rpc.read).not.toHaveBeenCalled()
  })

  it('discards a response completed after the account changes', async () => {
    let complete!: (response: { value: Lamports }) => void
    rpc.read.mockImplementationOnce(() => new Promise((resolve) => (complete = resolve)))
    const controller = new AbortController()
    const pending = readBalance({ address: account, abortSignal: controller.signal })
    controller.abort()
    complete({ value: lamports(999n) })
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  })
})
