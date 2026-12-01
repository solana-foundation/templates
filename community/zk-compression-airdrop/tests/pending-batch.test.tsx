import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import {
  createFailedToSendTransactionError,
  createTransactionMessage,
  failedSingleTransactionPlanResult,
  getBase58Decoder,
  setTransactionMessageFeePayer,
  signature,
} from '@solana/kit'
import { createSubmissionStore } from '../src/lib/airdrop-submissions'
import { useAirdrop } from '../src/features/airdrop/data-access/use-airdrop'
import { makeAccount } from './wallet-fixture'

const mocks = vi.hoisted(() => ({ context: {} as Record<string, unknown>, wallet: {}, prepare: vi.fn() }))
vi.mock('@/components/solana/solana-provider', () => ({ useSolana: () => mocks.context }))
vi.mock('@solana/kit-plugin-wallet/react', () => ({ useConnectedWallet: () => mocks.wallet }))
vi.mock('@/features/airdrop/data-access/airdrop-utils', async (original) => ({
  ...(await original<typeof import('../src/features/airdrop/data-access/airdrop-utils')>()),
  prepareAirdropBatch: mocks.prepare,
}))

const config = {
  network: 'https://api.devnet.solana.com',
  mintAddress: makeAccount(4).address,
  authority: makeAccount(1).address,
  decimals: 0,
  name: 'Test',
  symbol: 'T',
}
const data = {
  mint: config.mintAddress,
  decimals: 0,
  totalRecipients: 2,
  totalAmount: '2',
  recipients: [3, 5].map((id, index) => ({ recipient: makeAccount(id).address, amount: '1', index })),
  generatedAt: 'test',
}
const key = JSON.stringify([config.network, config.mintAddress])
const sentSignature = signature('1'.repeat(64))
const secondSignature = signature(getBase58Decoder().decode(new Uint8Array(64).fill(2)))

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

function setup() {
  const submissions = createSubmissionStore()
  const selected = { account: { address: config.authority } }
  const sendTransaction = vi.fn()
  const client = { wallet: { getState: () => ({ connected: selected }) }, sendTransaction }
  mocks.wallet = selected
  mocks.context = { client, submissions, cluster: { id: 'devnet' } }
  return { client, submissions, sendTransaction }
}

beforeEach(() => mocks.prepare.mockReset().mockResolvedValue([]))
afterEach(cleanup)

test.each(['network', 'wallet', 'unmount'])(
  'keeps confirming the submitted batch after %s changes and stops later batches',
  async (change) => {
    const { client, submissions, sendTransaction } = setup()
    const pending = deferred<{ context: { signature: string } }>()
    sendTransaction.mockImplementation((_instructions, options) => {
      options?.abortSignal?.addEventListener('abort', () => pending.reject(new Error('Confirmation aborted')))
      return pending.promise
    })
    const hook = renderHook(() => useAirdrop(config))
    let execution!: Promise<void>
    await act(async () => {
      execution = hook.result.current.executeAirdrop(data, 1)
      await Promise.resolve()
    })
    expect(sendTransaction).toHaveBeenCalledTimes(1)
    if (change === 'network') {
      mocks.context = { ...mocks.context, client: { ...client }, cluster: { id: 'testnet' } }
      hook.rerender()
    } else if (change === 'wallet') {
      mocks.wallet = { account: { address: makeAccount(2).address } }
      hook.rerender()
    } else hook.unmount()
    await act(async () => {
      pending.resolve({ context: { signature: sentSignature } })
      await execution
    })
    expect(submissions.get(key).progress).toMatchObject({
      currentBatch: 1,
      successfulMints: 1,
      signatures: [sentSignature],
    })
    expect(submissions.get(key).cluster).toBe('devnet')
    expect(sendTransaction).toHaveBeenCalledTimes(1)
    expect(mocks.prepare).toHaveBeenCalledTimes(1)
    expect(submissions.get(key).error).toContain('Airdrop stopped')
    hook.unmount()
    const restored = renderHook(() => useAirdrop(config))
    expect(restored.result.current.progress?.signatures).toEqual([sentSignature])
    await act(async () => restored.result.current.executeAirdrop(data, 1))
    expect(sendTransaction).toHaveBeenCalledTimes(1)
  },
)

test.each([false, true])(
  'preserves an unconfirmed signature without counting success (earlier batch: %s)',
  async (earlier) => {
    const { submissions, sendTransaction } = setup()
    if (earlier) sendTransaction.mockResolvedValueOnce({ context: { signature: sentSignature } })
    const message = setTransactionMessageFeePayer(config.authority, createTransactionMessage({ version: 1 }))
    sendTransaction.mockRejectedValueOnce(
      createFailedToSendTransactionError(
        failedSingleTransactionPlanResult(message, new Error('Confirmation unavailable'), {
          signature: secondSignature,
        }),
      ),
    )
    const hook = renderHook(() => useAirdrop(config))
    await act(async () => hook.result.current.executeAirdrop(data, 1))
    expect(submissions.get(key).progress).toMatchObject({
      currentBatch: earlier ? 1 : 0,
      successfulMints: earlier ? 1 : 0,
      signatures: earlier ? [sentSignature, secondSignature] : [secondSignature],
    })
    expect(sendTransaction).toHaveBeenCalledTimes(earlier ? 2 : 1)
    expect(submissions.get(key).error).toContain('Confirmation unavailable')
  },
)

test('does not invent a signature when the wallet rejects before sending', async () => {
  const { submissions, sendTransaction } = setup()
  sendTransaction.mockRejectedValueOnce(new Error('Wallet rejected the transaction'))
  const hook = renderHook(() => useAirdrop(config))
  await act(async () => hook.result.current.executeAirdrop(data, 1))
  expect(submissions.get(key).progress?.signatures).toEqual([])
  expect(submissions.get(key).progress?.successfulMints).toBe(0)
  expect(sendTransaction).toHaveBeenCalledTimes(1)
})

test('stops before requesting a signature when the network changes during preparation', async () => {
  const { client, submissions, sendTransaction } = setup()
  const pending = deferred<[]>()
  mocks.prepare.mockReturnValueOnce(pending.promise)
  const hook = renderHook(() => useAirdrop(config))
  let execution!: Promise<void>
  await act(async () => {
    execution = hook.result.current.executeAirdrop(data, 1)
  })
  mocks.context = { ...mocks.context, client: { ...client }, cluster: { id: 'testnet' } }
  hook.rerender()
  await act(async () => {
    pending.resolve([])
    await execution
  })
  expect(sendTransaction).not.toHaveBeenCalled()
  expect(submissions.get(key).submitted).toBe(false)
  expect(submissions.get(key).progress?.signatures).toEqual([])
})

test('continues through all batches when the wallet and network stay unchanged', async () => {
  const { submissions, sendTransaction } = setup()
  sendTransaction
    .mockResolvedValueOnce({ context: { signature: sentSignature } })
    .mockResolvedValueOnce({ context: { signature: secondSignature } })
  const hook = renderHook(() => useAirdrop(config))
  await act(async () => hook.result.current.executeAirdrop(data, 1))
  expect(submissions.get(key).progress).toMatchObject({
    currentBatch: 2,
    successfulMints: 2,
    signatures: [sentSignature, secondSignature],
  })
  expect(submissions.get(key).error).toBeNull()
  expect(sendTransaction).toHaveBeenCalledTimes(2)
})
