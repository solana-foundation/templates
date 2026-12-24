// The pair, the amounts, and the checks a quote and its transaction must pass before the wallet sees them.
import { quoteRefusals, swapRefusals, type Quote as CarbiumQuote, type QuoteParams } from '@carbium/sdk'

export const TOKENS = {
  SOL: { mint: 'So11111111111111111111111111111111111111112', decimals: 9 },
  USDC: { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', decimals: 6 },
}
export type Side = keyof typeof TOKENS

export const SLIPPAGE_BPS = 50
export const QUOTE_LIFETIME_MS = 30_000

export type Asked = Pick<QuoteParams, 'src_mint' | 'dst_mint' | 'slippage_bps'> & { amount_in: string }
export type Quote = Pick<
  CarbiumQuote,
  'quoteId' | 'inputMint' | 'outputMint' | 'srcAmountIn' | 'destAmountOut' | 'minAmountOut' | 'platformFee'
> & { route: { hop: number; percent: string; label: string }[] }

/** Why this quote is not the one asked for: another pair, more input, or a lower minimum. */
export const refuseQuote = (quote: Quote, asked: Asked): string[] => quoteRefusals(quote, asked)

/**
 * Why this transaction must not be signed: the quote is not the one asked for, or the transaction does more than the
 * quote, such as another signer, an added instruction, more input or a lower minimum. The bytes do not show who owns the
 * account that receives the output: the wallet's own preview does.
 */
export const refuseTransaction = (transaction: string, user: string, quote: Quote, asked: Asked): string[] => [
  ...refuseQuote(quote, asked),
  ...swapRefusals(transaction, { user, quote }),
]

/** Exact: "0.5" SOL becomes "500000000" lamports, with no floating point on the way. */
export function toBaseUnits(amount: string, decimals: number): string {
  const parts = /^(\d*)(?:\.(\d*))?$/.exec(amount.trim())
  if (!parts || (parts[2] ?? '').length > decimals) {
    throw new Error(`Enter a number with at most ${decimals} decimals.`)
  }
  const base = (parts[1] + (parts[2] ?? '').padEnd(decimals, '0')).replace(/^0+/, '')
  if (!base) throw new Error('Enter an amount above 0.')
  if (BigInt(base) > BigInt('18446744073709551615')) throw new Error('This amount is too large.')
  return base
}

/** Display only: base units as a rounded number. */
export const formatUnits = (amount: string | number, decimals: number) =>
  (Number(amount) / 10 ** decimals).toLocaleString('en-US', { maximumFractionDigits: Math.min(decimals, 6) })

/** An amount with the name of the token its mint stands for, never the name of what the form shows now. */
export function formatToken(amount: string, mint: string): string {
  const token = Object.entries(TOKENS).find(([, { mint: known }]) => known === mint)
  return token ? `${formatUnits(amount, token[1].decimals)} ${token[0]}` : `${amount} base units of ${mint}`
}
