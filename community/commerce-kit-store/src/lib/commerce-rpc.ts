import type { verifyPayment } from '@solana-commerce/headless'
import type { Signature } from '@solana/kit'
import type { AppClient } from './solana-client'

export function getCommerceVerificationRpc(rpc: Pick<AppClient['rpc'], 'getTransaction'>) {
  // Commerce Kit 0.1.1 requests V0; adapt only its RPC version limit, not its verification policy.
  return {
    getTransaction: (
      transactionSignature: Signature,
      config: { encoding: 'jsonParsed'; maxSupportedTransactionVersion: 0 },
    ) => rpc.getTransaction(transactionSignature, { ...config, maxSupportedTransactionVersion: 1 }),
  } as unknown as Parameters<typeof verifyPayment>[0]
}
