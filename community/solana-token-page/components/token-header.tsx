'use client'

import { useState } from 'react'
import { formatAge, formatCount, formatPct, formatUsd, shortAddress, UNKNOWN } from '@/lib/format'
import type { PanelState, TokenOverview } from '@/lib/view-types'
import { RefreshFailed } from './panel'
import { Price } from './price'

/** The token's own image, or its first letter when there is none or it does not load. */
export function TokenLogo({ url, name }: { url: string | null; name: string | null }) {
  const [failed, setFailed] = useState(false)
  if (!url || failed) {
    return (
      <span className="logo logo-letter" aria-hidden="true">
        {[...(name ?? '?').trim()][0]?.toUpperCase() ?? '?'}
      </span>
    )
  }
  return (
    // The image can be on any host, so it is loaded by the browser as it is, without telling that host which page asked.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="logo"
      src={url}
      alt=""
      width={56}
      height={56}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  )
}

function CopyAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // No permission to use the clipboard. The full address is in the title and in the address bar.
    }
  }
  return (
    <button type="button" className="copy" onClick={copy} title={address} aria-label={`Copy address ${address}`}>
      <span>{shortAddress(address)}</span>
      <span role="status">{copied ? 'Copied' : 'Copy'}</span>
    </button>
  )
}

/** A grey bar as wide as the text that will come. Screen readers skip it. */
const Bone = ({ text }: { text: string }) => (
  <span className="bone" aria-hidden="true">
    {text}
  </span>
)

export function TokenHeader({
  mint,
  state,
  sample,
  now,
}: {
  mint: string
  state: PanelState<TokenOverview>
  sample: boolean
  now: string
}) {
  const token = state.status === 'ready' ? state.data : null
  const loading = state.status === 'loading'
  const title = token?.name ?? token?.symbol ?? (loading ? 'Loading token' : 'Unnamed token')
  return (
    <div className="token-header" aria-busy={loading}>
      <div className="identity">
        <TokenLogo key={token?.imageUrl} url={token?.imageUrl ?? null} name={token?.symbol ?? token?.name ?? null} />
        <div>
          <h1 title={title}>{title}</h1>
          <p>
            {token?.symbol && token.name && <span className="symbol">{token.symbol}</span>}
            <CopyAddress address={mint} />
          </p>
        </div>
      </div>

      <div className="quote">
        <p className="quote-price">
          {loading ? <Bone text="$0.0000" /> : <Price value={token?.priceUsd ?? null} />}
          {sample && <span className="sample-tag">Sample</span>}
        </p>
        {token && (
          <p className="quote-age">
            {token.priceUsd === null
              ? (token.priceNote ?? 'No price is known for this token.')
              : token.priceObservedAt
                ? `Price from ${formatAge(token.priceObservedAt, now)} ago`
                : 'The age of this price is unknown'}
          </p>
        )}
        {state.status === 'ready' && state.refreshError && <RefreshFailed loadedAt={state.loadedAt} />}
      </div>

      <dl className="changes" aria-label="Change in market cap">
        {(token?.changes ?? ['5m', '15m', '1h', '4h'].map((label) => ({ label, pct: null }))).map(({ label, pct }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className={pct === null ? 'unknown' : pct > 0 ? 'up' : pct < 0 ? 'down' : undefined}>
              {loading ? <Bone text="+0.00%" /> : formatPct(pct, { signed: true })}
            </dd>
          </div>
        ))}
      </dl>

      <dl className="stats">
        {(token?.stats ?? STAT_PLACEHOLDERS).map(({ label, value, unit }) => {
          const text = unit === 'usd' ? formatUsd(value) : formatCount(value)
          return (
            <div key={label}>
              <dt>{label}</dt>
              <dd className={text === UNKNOWN ? 'unknown' : undefined}>{loading ? <Bone text="$00.0K" /> : text}</dd>
            </div>
          )
        })}
      </dl>
    </div>
  )
}

const STAT_PLACEHOLDERS: TokenOverview['stats'] = [
  'Market cap',
  'Liquidity',
  '24h volume',
  '24h trades',
  'Holders',
].map((label) => ({ label, value: null, unit: 'usd' }))
