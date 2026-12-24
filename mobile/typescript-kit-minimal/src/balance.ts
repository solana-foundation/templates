import type { Address, Lamports } from '@solana/kit'

import { client } from './rpc'

/** One balance read; disconnecting or changing accounts cancels it. */
export async function readBalance({
  abortSignal,
  address,
  minContextSlot,
}: {
  abortSignal: AbortSignal
  address: Address
  minContextSlot?: bigint
}): Promise<Lamports> {
  abortSignal.throwIfAborted()
  const { value } = await client.rpc
    .getBalance(address, { commitment: 'confirmed', ...(minContextSlot === undefined ? {} : { minContextSlot }) })
    .send({ abortSignal })
  abortSignal.throwIfAborted()
  return value
}
