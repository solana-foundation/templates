// Builds one unsigned transaction for the visitor's own wallet: one build per request, not retried.
// Nothing on the server signs or sends. The page checks the bytes and hands them to the wallet.
import { address, answer, carbium, fields, Refusal } from '@/lib/carbium'

export async function POST(request: Request) {
  return answer(async () => {
    const body = await fields(request, ['quoteId', 'userPubkey'])
    if (typeof body.quoteId !== 'string' || !/^[0-9a-f]{32}$/.test(body.quoteId)) {
      throw new Refusal(400, 'quoteId must be one from /api/quote')
    }
    const built = await carbium().quote.swap(
      { quote_id: body.quoteId, user_pubkey: address(body.userPubkey, 'userPubkey') },
      { retry: false },
    )
    return { transaction: built.transaction }
  })
}
