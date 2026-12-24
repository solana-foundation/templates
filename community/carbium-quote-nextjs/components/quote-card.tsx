'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  getBase58Decoder,
  getBase64Encoder,
  getTransactionDecoder,
  signAndSendTransactionWithSigners,
} from '@solana/kit'
import { useConnectedWallet } from '@solana/kit-plugin-wallet/react'
import { api, messageOf } from '@/lib/api'
import {
  formatToken,
  QUOTE_LIFETIME_MS,
  refuseQuote,
  refuseTransaction,
  SLIPPAGE_BPS,
  toBaseUnits,
  TOKENS,
  type Asked,
  type Quote,
  type Side,
} from '@/lib/quote'
import { client, explorerUrl, useWalletReady } from '@/lib/wallet'

type Held = { quote: Quote; asked: Asked; expiresAt: number }

const primaryButton =
  'w-full cursor-pointer rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50'

function amountProblem(amount: string, side: Side): string | undefined {
  try {
    toBaseUnits(amount, TOKENS[side].decimals)
  } catch (error) {
    return messageOf(error)
  }
}

export function QuoteCard() {
  const ready = useWalletReady()
  const wallet = useConnectedWallet(client)
  const connected = ready ? wallet : null

  const [from, setFrom] = useState<Side>('SOL')
  const [amount, setAmount] = useState('0.01')
  const [held, setHeld] = useState<Held>()
  const [expired, setExpired] = useState(false)
  const [busy, setBusy] = useState<'quote' | 'wallet'>()
  const [error, setError] = useState<string>()
  const [signature, setSignature] = useState<string>()
  // Raised by every new quote and every changed input: an answer to an older number is dropped.
  const turn = useRef(0)

  const to: Side = from === 'SOL' ? 'USDC' : 'SOL'
  const problem = amountProblem(amount, from)

  // One timeout per quote, to turn the button off. Nothing is asked again on its own.
  useEffect(() => {
    if (!held) return
    const timer = setTimeout(() => setExpired(true), held.expiresAt - Date.now())
    return () => clearTimeout(timer)
  }, [held])

  function clear() {
    turn.current += 1
    setHeld(undefined)
    setExpired(false)
    setBusy(undefined)
    setError(undefined)
    setSignature(undefined)
  }

  async function getQuote(event: FormEvent) {
    event.preventDefault()
    if (problem || busy) return
    clear()
    const mine = turn.current
    const asked: Asked = {
      src_mint: TOKENS[from].mint,
      dst_mint: TOKENS[to].mint,
      amount_in: toBaseUnits(amount, TOKENS[from].decimals),
      slippage_bps: SLIPPAGE_BPS,
    }
    const expiresAt = Date.now() + QUOTE_LIFETIME_MS
    setBusy('quote')
    try {
      const quote = await api<Quote>('/api/quote', {
        body: { inputMint: asked.src_mint, outputMint: asked.dst_mint, amount: asked.amount_in },
      })
      if (mine !== turn.current) return
      const why = refuseQuote(quote, asked)
      if (why.length) throw new Error(`Quote refused: ${why.join('; ')}.`)
      setHeld({ quote, asked, expiresAt })
    } catch (cause) {
      if (mine === turn.current) setError(messageOf(cause))
    } finally {
      if (mine === turn.current) setBusy(undefined)
    }
  }

  // One click, one unsigned transaction. The wallet shows it, then signs and sends it itself.
  async function reviewInWallet() {
    if (!held || !connected?.signer || busy) return
    if (Date.now() >= held.expiresAt) return setExpired(true)
    const { quote, asked } = held
    const user = connected.account.address
    setBusy('wallet')
    setError(undefined)
    try {
      const { transaction } = await api<{ transaction: string }>('/api/swap', {
        body: {
          quoteId: quote.quoteId,
          userPubkey: user,
          inputMint: quote.inputMint,
          outputMint: quote.outputMint,
          srcAmountIn: quote.srcAmountIn,
          minAmountOut: quote.minAmountOut,
        },
      })
      const why = refuseTransaction(transaction, user, quote, asked)
      if (why.length) throw new Error(`Not passed to the wallet: ${why.join('; ')}.`)
      if (Date.now() >= held.expiresAt) return setExpired(true) // it ran out while the transaction was built
      const decoded = getTransactionDecoder().decode(getBase64Encoder().encode(transaction))
      const sent = await signAndSendTransactionWithSigners([connected.signer], decoded)
      setHeld(undefined)
      setSignature(getBase58Decoder().decode(sent))
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setBusy(undefined)
    }
  }

  const sending = busy === 'wallet'
  const stale = expired && !sending

  return (
    <section className="min-w-0 rounded-2xl border border-border bg-card p-6">
      <h2 className="text-sm font-semibold">Quote</h2>
      <form className="mt-4 space-y-3" onSubmit={getQuote}>
        <label htmlFor="amount" className="block text-xs font-medium">
          Amount in {from}
        </label>
        <div className="flex gap-2">
          <input
            id="amount"
            value={amount}
            inputMode="decimal"
            autoComplete="off"
            disabled={sending}
            aria-invalid={problem !== undefined}
            aria-describedby={problem ? 'amount-problem' : undefined}
            onChange={(event) => {
              setAmount(event.target.value)
              clear()
            }}
            className="w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2 text-sm tabular-nums disabled:opacity-50"
          />
          <button
            type="button"
            disabled={sending}
            aria-label={`Direction: ${from} to ${to}. Switch to ${to} to ${from}`}
            onClick={() => {
              setFrom(to)
              clear()
            }}
            className="cursor-pointer rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium whitespace-nowrap transition hover:bg-cream disabled:cursor-not-allowed disabled:opacity-50"
          >
            {from} to {to} <span aria-hidden="true">⇄</span>
          </button>
        </div>
        {problem && (
          <p id="amount-problem" className="text-xs text-destructive">
            {problem}
          </p>
        )}
        <button type="submit" disabled={busy !== undefined || problem !== undefined} className={primaryButton}>
          {busy === 'quote' ? 'Getting a quote...' : 'Get a quote'}
        </button>
      </form>

      <div aria-live="polite">
        {held && (
          <div className="mt-5 space-y-4 border-t border-border pt-5">
            <QuoteDetails {...held} />
            <button
              type="button"
              disabled={busy !== undefined || stale || !connected?.signer}
              onClick={reviewInWallet}
              className={primaryButton}
            >
              {sending ? 'Checking, then your wallet opens...' : 'Review in my wallet'}
            </button>
            <p className="text-xs text-muted">
              {stale
                ? 'This quote has expired. Get a new one.'
                : !connected
                  ? 'Connect a wallet to continue. A quote lasts 30 seconds.'
                  : !connected.signer
                    ? 'This wallet account is read-only and cannot sign.'
                    : 'A quote lasts 30 seconds. Nothing is sent until you approve it in your wallet.'}
            </p>
          </div>
        )}
        {signature && (
          <p className="mt-5 border-t border-border pt-5 text-sm">
            Your wallet sent the transaction.{' '}
            <a
              href={explorerUrl(`/tx/${signature}`)}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium underline"
            >
              See on the explorer whether it landed
            </a>
          </p>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm [overflow-wrap:anywhere] text-destructive">
          {error}
        </p>
      )}
    </section>
  )
}

// Every name and amount comes from the quote itself, not from what the form shows.
function QuoteDetails({ quote, asked }: Held) {
  const rows = [
    ['You pay', formatToken(quote.srcAmountIn, quote.inputMint)],
    ['You receive about', formatToken(quote.destAmountOut, quote.outputMint)],
    ['You receive at least', formatToken(quote.minAmountOut, quote.outputMint)],
  ]
  if (quote.platformFee) {
    const { amount, feeBps, mint } = quote.platformFee
    rows.push([`Router fee (${feeBps / 100}%)`, formatToken(amount, mint)])
  }
  return (
    <>
      <dl className="space-y-2 text-sm">
        {rows.map(([name, value]) => (
          <div key={name} className="flex flex-wrap justify-between gap-x-4">
            <dt className="text-muted">{name}</dt>
            <dd className="font-medium whitespace-nowrap tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {quote.srcAmountIn !== asked.amount_in && (
        <p className="text-xs text-destructive">
          Only part of your amount can fill: you asked for {formatToken(asked.amount_in, quote.inputMint)}.
        </p>
      )}
      <div>
        <h3 className="text-xs font-medium">Route</h3>
        <ul className="mt-2 space-y-1.5">
          {quote.route.map((leg, index) => (
            <li
              key={index}
              className="flex items-center justify-between gap-3 rounded-lg bg-cream px-3 py-2 font-mono text-xs"
            >
              <span className="min-w-0 truncate">
                {leg.hop + 1}. {leg.label}
              </span>
              <span>{leg.percent}%</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}
