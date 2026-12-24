// Builds one unsigned transaction for the visitor's own wallet and simulates it on an RPC that is not Carbium's: one build
// and one simulation per request, not retried. Nothing on the server signs or sends. The page checks the bytes as well and
// hands them to the wallet.
import { swapBalanceRefusals } from '@carbium/sdk'
import { address, answer, baseUnits, carbium, fields, Refusal } from '@/lib/carbium'
import { limit } from '@/lib/limit'
import { secondRpc } from '@/lib/simulate'

/** What the wallet may spend in SOL beyond the quote, the network fee and rent: charges of the exchanges on the route. */
const MAX_EXTRA_LAMPORTS = 1_000_000

export async function POST(request: Request) {
  return answer(async () => {
    const body = await fields(request, [
      'quoteId',
      'userPubkey',
      'inputMint',
      'outputMint',
      'srcAmountIn',
      'minAmountOut',
    ])
    if (typeof body.quoteId !== 'string' || !/^[0-9a-f]{32}$/.test(body.quoteId)) {
      throw new Refusal(400, 'quoteId must be one from /api/quote')
    }
    const user = address(body.userPubkey, 'userPubkey')
    const quote = {
      inputMint: address(body.inputMint, 'inputMint'),
      outputMint: address(body.outputMint, 'outputMint'),
      srcAmountIn: baseUnits(body.srcAmountIn, 'srcAmountIn'),
      minAmountOut: baseUnits(body.minAmountOut, 'minAmountOut'),
    }
    limit(request, 'swap')
    const { transaction } = await carbium().quote.swap({ quote_id: body.quoteId, user_pubkey: user }, { retry: false })
    // The bytes show the amounts, not which token accounts are paid from and to. The wallet's balances in a simulation do.
    const why = await swapBalanceRefusals(secondRpc, transaction, { user, quote, maxLamportsSpent: MAX_EXTRA_LAMPORTS })
    if (why.length) throw new Refusal(422, `Refused after a simulation: ${why.join('; ')}.`)
    return { transaction }
  })
}
