import { verifyPayment } from '@solana-commerce/headless'
import { expect, it, vi } from 'vitest'
import { getCommerceVerificationRpc } from '../src/lib/commerce-rpc'

const transactionSignature = '1'.repeat(64)
const recipient = '11111111111111111111111111111112'
const mint = '11111111111111111111111111111113'

it('uses the Commerce Kit verifier with a V1-capable RPC request', async () => {
  const transaction = {
    version: 1,
    blockTime: 123n,
    meta: {
      err: null,
      preTokenBalances: [],
      postTokenBalances: [{ accountIndex: 0, owner: recipient, mint, uiTokenAmount: { amount: '1000000' } }],
    },
    transaction: { message: { accountKeys: [{ pubkey: recipient }] } },
  }
  const send = vi.fn().mockResolvedValue(transaction)
  const getTransaction = vi.fn(() => ({ send }))
  const rpc = { getTransaction } as unknown as Parameters<typeof getCommerceVerificationRpc>[0]
  const result = await verifyPayment(getCommerceVerificationRpc(rpc), transactionSignature, 1_000_000, recipient, mint)
  expect(result.verified).toBe(true)
  expect(getTransaction).toHaveBeenCalledExactlyOnceWith(transactionSignature, {
    encoding: 'jsonParsed',
    maxSupportedTransactionVersion: 1,
  })
  expect(send).toHaveBeenCalledOnce()
})

it('preserves the Commerce Kit not-found result', async () => {
  const getTransaction = vi.fn(() => ({ send: vi.fn().mockResolvedValue(null) }))
  const rpc = { getTransaction } as unknown as Parameters<typeof getCommerceVerificationRpc>[0]
  expect(await verifyPayment(getCommerceVerificationRpc(rpc), transactionSignature)).toMatchObject({
    verified: false,
    signature: transactionSignature,
    error: 'Transaction not found',
  })
})

it('preserves RPC failures instead of reporting a successful payment', async () => {
  const getTransaction = vi.fn(() => ({ send: vi.fn().mockRejectedValue(new Error('RPC unavailable')) }))
  const rpc = { getTransaction } as unknown as Parameters<typeof getCommerceVerificationRpc>[0]
  expect(await verifyPayment(getCommerceVerificationRpc(rpc), transactionSignature)).toMatchObject({
    verified: false,
    error: 'RPC unavailable',
  })
})
