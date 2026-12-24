// The second opinion: one simulation of a transaction on any Solana RPC but Carbium's, since the service that builds a
// transaction must not also be the one that vouches for it. The page cannot ask the public endpoint itself: it refuses
// calls that come from web pages.
import 'server-only'
import type { RpcApi } from '@carbium/sdk'
import { Refusal } from '@/lib/carbium'

const RPC_URL = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com'

// Asked once, for 10 seconds at most. The address may hold your RPC's own key, so no error repeats it.
async function simulateTransaction(...params: unknown[]): Promise<unknown> {
  if (!URL.canParse(RPC_URL)) {
    throw new Refusal(500, 'SOLANA_RPC_URL is not a full address: start it with https://.')
  }
  if (/(^|\.)carbium\.(sh|io)$/.test(new URL(RPC_URL).hostname)) {
    throw new Refusal(500, "SOLANA_RPC_URL is Carbium's own RPC. The simulation needs another one.")
  }
  const answer = await fetch(RPC_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'simulateTransaction', params }),
    signal: AbortSignal.timeout(10_000),
  })
    .then((response) => response.json())
    .catch(() => undefined)
  if (!answer?.result) {
    const said = typeof answer?.error?.message === 'string' ? ` It said: ${answer.error.message}` : ''
    throw new Refusal(502, `The RPC in SOLANA_RPC_URL did not simulate the transaction, so it is not passed on.${said}`)
  }
  return answer.result
}

export const secondRpc = { simulateTransaction } as Pick<RpcApi, 'simulateTransaction'>
