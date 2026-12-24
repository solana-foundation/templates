'use client'

import { useEffect, useState } from 'react'
import { CarbiumTokens } from '@carbium/sdk/tokens'
import { useConnectedWallet } from '@solana/kit-plugin-wallet/react'
import type { Portfolio } from '@/app/api/portfolio/route'
import { api, messageOf } from '@/lib/api'
import { formatUnits } from '@/lib/quote'
import { client, shorten, useWalletReady } from '@/lib/wallet'

// Carbium's token API needs no key, so the browser loads token logos from it directly.
const tokenApi = new CarbiumTokens()

const dollars = (value: number | null) => {
  if (value == null) return 'no price'
  if (value > 0 && value < 0.01) return '<$0.01'
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
}

export function HoldingsCard({ hasKey }: { hasKey: boolean }) {
  const ready = useWalletReady()
  const wallet = useConnectedWallet(client)
  const owner = ready ? wallet?.account.address : undefined

  return (
    <section className="min-w-0 rounded-2xl border border-border bg-card p-6">
      <h2 className="text-sm font-semibold">Holdings</h2>
      {!hasKey ? (
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Optional. To list what a wallet holds, set <code className="font-mono text-xs">CARBIUM_KEY</code> to a free
          key from{' '}
          <a href="https://carbium.sh" target="_blank" rel="noopener noreferrer" className="underline">
            carbium.sh
          </a>{' '}
          and restart the app. Quotes work without it.
        </p>
      ) : !owner ? (
        <p className="mt-2 text-sm text-muted">Connect a wallet to list what it holds.</p>
      ) : (
        <Holdings key={owner} owner={owner} />
      )}
    </section>
  )
}

// Mounted once per address, so one wallet's answer can never show under another. It reads when it mounts and when the
// visitor presses Reload, never on a timer.
function Holdings({ owner }: { owner: string }) {
  const [reads, setReads] = useState(0)
  const [result, setResult] = useState<{ read: number; portfolio?: Portfolio; error?: string }>()

  useEffect(() => {
    const abort = new AbortController()
    api<Portfolio>(`/api/portfolio?owner=${owner}`, { signal: abort.signal }).then(
      (portfolio) => !abort.signal.aborted && setResult({ read: reads, portfolio }),
      (error) => !abort.signal.aborted && setResult({ read: reads, error: messageOf(error) }),
    )
    return () => abort.abort()
  }, [owner, reads])

  const loading = result?.read !== reads
  return (
    <>
      <div className="mt-3" aria-live="polite" aria-busy={loading}>
        {loading ? (
          <p className="text-sm text-muted">Loading holdings...</p>
        ) : result?.portfolio ? (
          <HoldingsList portfolio={result.portfolio} />
        ) : (
          <p className="text-sm [overflow-wrap:anywhere] text-destructive">Holdings did not load: {result?.error}</p>
        )}
      </div>
      <button
        type="button"
        disabled={loading}
        onClick={() => setReads(reads + 1)}
        className="mt-4 cursor-pointer rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium transition hover:bg-cream disabled:cursor-not-allowed disabled:opacity-50"
      >
        Reload
      </button>
    </>
  )
}

function HoldingsList({ portfolio }: { portfolio: Portfolio }) {
  const { lamports, solUsd, tokens, others, cut, unpriced } = portfolio
  const notes = [
    others > 0 && `Plus ${others.toLocaleString('en-US')} NFTs or other assets.`,
    cut && 'This wallet holds more than one page: only its first 1,000 assets are read.',
    unpriced > 0 && `USD values cover the first tokens only: ${unpriced.toLocaleString('en-US')} have none.`,
  ].filter((note) => note !== false)
  return (
    <>
      {/* A scrolling region must take the keyboard, so it is focusable and named. */}
      <div role="region" aria-label="Tokens held" tabIndex={0} className="max-h-80 overflow-y-auto">
        <ul className="divide-y divide-border text-sm">
          <li className="flex items-center justify-between gap-3 py-2 pr-2">
            <span className="font-medium">
              {lamports == null ? 'SOL balance not available' : `${formatUnits(lamports, 9)} SOL`}
            </span>
            <span className="text-muted tabular-nums">
              {lamports != null && solUsd != null && dollars((lamports / 1e9) * solUsd)}
            </span>
          </li>
          {tokens.map((token) => (
            <li key={token.mint} className="flex items-center justify-between gap-3 py-2 pr-2">
              <span className="flex min-w-0 items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- token logos come from any mint */}
                <img
                  src={tokenApi.imageUrl(token.mint)}
                  alt=""
                  width={20}
                  height={20}
                  loading="lazy"
                  className="size-5 shrink-0 rounded-full bg-cream"
                />
                {/* Anyone can name a token SOL: the mint tells them apart. */}
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">
                    {formatUnits(token.balance, token.decimals)} {token.symbol}
                  </span>
                  <span className="font-mono text-xs text-muted">{shorten(token.mint)}</span>
                </span>
              </span>
              <span className="text-muted tabular-nums">{dollars(token.usd)}</span>
            </li>
          ))}
        </ul>
      </div>
      {notes.map((note) => (
        <p key={note} className="mt-2 text-xs text-muted">
          {note}
        </p>
      ))}
    </>
  )
}
