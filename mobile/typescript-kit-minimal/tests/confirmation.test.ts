import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getBase58Decoder } from '@solana/kit'

const rpc = vi.hoisted(() => ({ subscribe: vi.fn(), notifications: vi.fn(), statuses: vi.fn(), read: vi.fn() }))
vi.mock('../src/rpc', () => ({
  client: {
    rpc: { getSignatureStatuses: rpc.statuses },
    rpcSubscriptions: { signatureNotifications: rpc.notifications },
  },
}))
import { confirmTransaction } from '../src/confirmation'

const transactionSignature = getBase58Decoder().decode(new Uint8Array(64).fill(1))
let notify: (value: { context: { slot: bigint }; value: { err: null | 'AccountNotFound' } }) => void
let subscriptionSignal: AbortSignal

beforeEach(() => {
  vi.useFakeTimers()
  rpc.read.mockReset().mockResolvedValue({ value: [null] })
  rpc.statuses.mockReset().mockReturnValue({ send: rpc.read })
  rpc.notifications.mockReset().mockReturnValue({ subscribe: rpc.subscribe })
  rpc.subscribe.mockReset().mockImplementation(async ({ abortSignal }: { abortSignal: AbortSignal }) => {
    subscriptionSignal = abortSignal
    return {
      [Symbol.asyncIterator]() {
        return {
          next: () =>
            new Promise((resolve, reject) => {
              notify = (value) => resolve({ value, done: false })
              abortSignal.addEventListener('abort', () => reject(abortSignal.reason), { once: true })
            }),
          return: async () => ({ done: true }),
        }
      },
    }
  })
})

afterEach(() => vi.useRealTimers())

describe('one-shot transaction confirmation', () => {
  it('waits for a confirmed notification without polling and closes the subscription', async () => {
    const pending = confirmTransaction(transactionSignature, new AbortController().signal)
    const completed = vi.fn()
    void pending.then(completed)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(completed).not.toHaveBeenCalled()
    expect(rpc.read).toHaveBeenCalledTimes(1)
    expect(rpc.notifications).toHaveBeenCalledWith(transactionSignature, { commitment: 'confirmed' })
    expect(rpc.statuses).toHaveBeenCalledWith([transactionSignature], { searchTransactionHistory: true })
    notify({ context: { slot: 456n }, value: { err: null } })
    await expect(pending).resolves.toBe(456n)
    expect(subscriptionSignal.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each(['confirmed', 'finalized'])('accepts an already %s signature', async (confirmationStatus) => {
    rpc.read.mockResolvedValueOnce({ value: [{ slot: 789n, err: null, confirmationStatus }] })
    await expect(confirmTransaction(transactionSignature, new AbortController().signal)).resolves.toBe(789n)
    expect(rpc.read).toHaveBeenCalledTimes(1)
    expect(subscriptionSignal.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not accept a processed status as confirmed', async () => {
    rpc.read.mockResolvedValueOnce({ value: [{ slot: 123n, err: null, confirmationStatus: 'processed' }] })
    const pending = confirmTransaction(transactionSignature, new AbortController().signal)
    await vi.advanceTimersByTimeAsync(0)
    notify({ context: { slot: 456n }, value: { err: null } })
    await expect(pending).resolves.toBe(456n)
  })

  it('waits for confirmation even if the processed status reports an error', async () => {
    rpc.read.mockResolvedValueOnce({ value: [{ slot: 123n, err: 'AccountNotFound', confirmationStatus: 'processed' }] })
    const pending = confirmTransaction(transactionSignature, new AbortController().signal)
    const confirmed = expect(pending).resolves.toBe(456n)
    await vi.advanceTimersByTimeAsync(0)
    notify({ context: { slot: 456n }, value: { err: null } })
    await confirmed
    expect(rpc.read).toHaveBeenCalledTimes(1)
  })

  it('reports an execution failure from the subscription', async () => {
    const pending = confirmTransaction(transactionSignature, new AbortController().signal)
    const rejected = expect(pending).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(0)
    notify({ context: { slot: 456n }, value: { err: 'AccountNotFound' } })
    await rejected
    expect(subscriptionSignal.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('reports an execution failure from the status lookup', async () => {
    rpc.read.mockResolvedValueOnce({ value: [{ slot: 123n, err: 'AccountNotFound', confirmationStatus: 'confirmed' }] })
    await expect(confirmTransaction(transactionSignature, new AbortController().signal)).rejects.toThrow()
    expect(subscriptionSignal.aborted).toBe(true)
  })

  it('times out without polling and cleans up', async () => {
    const pending = confirmTransaction(transactionSignature, new AbortController().signal)
    const rejected = expect(pending).rejects.toMatchObject({ name: 'TimeoutError' })
    await vi.advanceTimersByTimeAsync(60_000)
    await rejected
    expect(rpc.read).toHaveBeenCalledTimes(1)
    expect(subscriptionSignal.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('cancels when the account disconnects', async () => {
    const controller = new AbortController()
    const pending = confirmTransaction(transactionSignature, controller.signal)
    const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    await vi.advanceTimersByTimeAsync(0)
    controller.abort()
    await rejected
    expect(subscriptionSignal.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not start a subscription for an already cancelled operation', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(confirmTransaction(transactionSignature, controller.signal)).rejects.toThrow()
    expect(rpc.subscribe).not.toHaveBeenCalled()
  })

  it('does not retry an unavailable WebSocket', async () => {
    rpc.subscribe.mockRejectedValueOnce(new Error('WebSocket unavailable'))
    await expect(confirmTransaction(transactionSignature, new AbortController().signal)).rejects.toThrow('WebSocket')
    expect(rpc.subscribe).toHaveBeenCalledTimes(1)
    expect(rpc.read).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('waits for the existing HTTP lookup after a WebSocket setup failure', async () => {
    rpc.subscribe.mockRejectedValueOnce(new Error('WebSocket unavailable'))
    let complete!: (value: unknown) => void
    rpc.read.mockImplementationOnce(() => new Promise((resolve) => (complete = resolve)))
    const pending = confirmTransaction(transactionSignature, new AbortController().signal)
    const completed = vi.fn()
    void pending.then(completed)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(completed).not.toHaveBeenCalled()
    expect(rpc.read).toHaveBeenCalledTimes(1)
    complete({ value: [{ slot: 789n, err: null, confirmationStatus: 'confirmed' }] })
    await expect(pending).resolves.toBe(789n)
    expect(rpc.subscribe).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('can confirm through HTTP after the notification stream disconnects', async () => {
    rpc.subscribe.mockImplementationOnce(async ({ abortSignal }: { abortSignal: AbortSignal }) => {
      subscriptionSignal = abortSignal
      return {
        [Symbol.asyncIterator]() {
          return {
            next: async () => {
              throw new Error('WebSocket disconnected')
            },
          }
        },
      }
    })
    rpc.read.mockResolvedValueOnce({ value: [{ slot: 789n, err: null, confirmationStatus: 'finalized' }] })
    await expect(confirmTransaction(transactionSignature, new AbortController().signal)).resolves.toBe(789n)
    expect(rpc.read).toHaveBeenCalledTimes(1)
    expect(subscriptionSignal.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not delay an execution failure while the HTTP lookup is pending', async () => {
    rpc.read.mockImplementationOnce(() => new Promise(() => {}))
    const pending = confirmTransaction(transactionSignature, new AbortController().signal)
    const rejected = expect(pending).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(0)
    notify({ context: { slot: 456n }, value: { err: 'AccountNotFound' } })
    await rejected
    expect(subscriptionSignal.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('checks HTTP immediately when WebSocket setup never completes', async () => {
    rpc.subscribe.mockImplementationOnce(({ abortSignal }: { abortSignal: AbortSignal }) => {
      subscriptionSignal = abortSignal
      return new Promise(() => {})
    })
    rpc.read.mockResolvedValueOnce({ value: [{ slot: 789n, err: null, confirmationStatus: 'confirmed' }] })
    await expect(confirmTransaction(transactionSignature, new AbortController().signal)).resolves.toBe(789n)
    expect(rpc.read).toHaveBeenCalledTimes(1)
    expect(subscriptionSignal.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('times out even if WebSocket setup ignores cancellation', async () => {
    rpc.subscribe.mockImplementationOnce(({ abortSignal }: { abortSignal: AbortSignal }) => {
      subscriptionSignal = abortSignal
      return new Promise(() => {})
    })
    const pending = confirmTransaction(transactionSignature, new AbortController().signal)
    const rejected = expect(pending).rejects.toMatchObject({ name: 'TimeoutError' })
    await vi.advanceTimersByTimeAsync(60_000)
    await rejected
    expect(rpc.read).toHaveBeenCalledTimes(1)
    expect(subscriptionSignal.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('cancels independently of a stuck subscription setup', async () => {
    rpc.subscribe.mockImplementationOnce(() => new Promise(() => {}))
    const controller = new AbortController()
    const pending = confirmTransaction(transactionSignature, controller.signal)
    const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    controller.abort()
    await rejected
    expect(rpc.read).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('accepts a confirmed notification even if the HTTP lookup never completes', async () => {
    rpc.read.mockImplementationOnce(() => new Promise(() => {}))
    const pending = confirmTransaction(transactionSignature, new AbortController().signal)
    await vi.advanceTimersByTimeAsync(0)
    notify({ context: { slot: 456n }, value: { err: null } })
    await expect(pending).resolves.toBe(456n)
    expect(rpc.read).toHaveBeenCalledTimes(1)
    expect(subscriptionSignal.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps listening after HTTP 429 without retrying the lookup', async () => {
    rpc.read.mockRejectedValueOnce(new Error('HTTP error (429)'))
    const pending = confirmTransaction(transactionSignature, new AbortController().signal)
    setTimeout(() => notify({ context: { slot: 456n }, value: { err: null } }), 1000)
    await Promise.all([expect(pending).resolves.toBe(456n), vi.advanceTimersByTimeAsync(1000)])
    expect(rpc.read).toHaveBeenCalledTimes(1)
    expect(subscriptionSignal.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('reports the HTTP failure when both transports fail', async () => {
    rpc.subscribe.mockRejectedValueOnce(new Error('WebSocket unavailable'))
    rpc.read.mockRejectedValueOnce(new Error('HTTP error (429)'))
    await expect(confirmTransaction(transactionSignature, new AbortController().signal)).rejects.toThrow('429')
    expect(rpc.read).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })
})
