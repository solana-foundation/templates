// One quote, amounts in base units. It is valid for 30 seconds; nothing is built or sent.
import { address, answer, carbium, fields, Refusal } from '@/lib/carbium'
import { SLIPPAGE_BPS, type Quote } from '@/lib/quote'

export async function POST(request: Request) {
  return answer(async (): Promise<Quote> => {
    const body = await fields(request, ['inputMint', 'outputMint', 'amount'])
    if (typeof body.amount !== 'string' || !/^[1-9]\d{0,19}$/.test(body.amount)) {
      throw new Refusal(400, 'amount must be base units, as a decimal string')
    }
    const quote = await carbium().quote.quote({
      src_mint: address(body.inputMint, 'inputMint'),
      dst_mint: address(body.outputMint, 'outputMint'),
      amount_in: body.amount,
      slippage_bps: SLIPPAGE_BPS,
    })
    return {
      quoteId: quote.quoteId,
      inputMint: quote.inputMint,
      outputMint: quote.outputMint,
      srcAmountIn: quote.srcAmountIn,
      destAmountOut: quote.destAmountOut,
      minAmountOut: quote.minAmountOut,
      platformFee: quote.platformFee,
      route: quote.routePlan.map((leg) => ({ hop: leg.hop, percent: leg.percent, label: leg.swapInfo.label })),
    }
  })
}
