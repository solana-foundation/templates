'use client'

import { useCallback, useEffect, useState } from 'react'
import { formatCount } from '@/lib/format'
import type { ActiveTokens, ApiResult, PanelState } from '@/lib/view-types'
import { Panel } from './panel'
import { TokenLogo } from './token-header'
import { AddressForm, TopBar } from './top-bar'

interface ViewProps {
  sample: boolean
  rejected: string | null
  active: PanelState<ActiveTokens>
  onRetry: () => void
}

export function StartView({ sample, rejected, active, onRetry }: ViewProps) {
  return (
    <div className="page">
      <TopBar sample={sample} />
      <main className="start">
        <h1>Open a token</h1>
        {rejected !== null && (
          <p className="rejected" role="alert">
            “{rejected.length > 60 ? `${rejected.slice(0, 60)}…` : rejected}” is not a Solana token address. An address
            has 32 to 44 letters and digits, without 0, O, I and l.
          </p>
        )}
        <AddressForm autoFocus />
        {sample ? (
          <p>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/">Open the sample token</a>
          </p>
        ) : (
          <Panel
            id="active"
            title="Bought by known traders"
            state={active}
            onRetry={onRetry}
            isEmpty={(data) => data.tokens.length === 0}
            empty={<p>No token stands out in the last hours. Paste an address to open any token.</p>}
          >
            {({ tokens, windowHours }) => (
              <>
                <p className="panel-summary">
                  In the last {windowHours} {windowHours === 1 ? 'hour' : 'hours'}.
                </p>
                <ul className="active-tokens">
                  {tokens.map((t) => (
                    <li key={t.address}>
                      <a href={`/?mint=${t.address}`}>
                        <TokenLogo url={t.imageUrl} name={t.symbol ?? t.name} />
                        <span className="active-name">
                          <span>{t.name ?? 'Unnamed token'}</span>
                          <span className="symbol">{t.symbol}</span>
                        </span>
                        <span className="active-count">
                          <span className="known-mark" aria-hidden="true" />{' '}
                          {t.knownTraders === null
                            ? 'count unknown'
                            : `${formatCount(t.knownTraders)} ${t.knownTraders === 1 ? 'trader' : 'traders'}`}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Panel>
        )}
      </main>
      {!sample && (
        <footer>
          <p>
            <a href="https://madeonsol.com">Powered by MadeOnSol</a>
          </p>
        </footer>
      )}
    </div>
  )
}

export function StartScreen({ sample, rejected }: { sample: boolean; rejected: string | null }) {
  const [active, setActive] = useState<PanelState<ActiveTokens>>({ status: 'loading' })

  const load = useCallback(async () => {
    let result: ApiResult<ActiveTokens>
    try {
      result = (await (await fetch('/api/active')).json()) as ApiResult<ActiveTokens>
    } catch {
      result = { ok: false, error: { kind: 'network', retryAfterSeconds: null } }
    }
    setActive(
      result.ok
        ? { status: 'ready', data: result.data, loadedAt: result.loadedAt }
        : { status: 'error', error: result.error },
    )
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!sample) void load()
  }, [load, sample])

  const retry = useCallback(() => {
    setActive({ status: 'loading' })
    void load()
  }, [load])

  return <StartView sample={sample} rejected={rejected} active={active} onRetry={retry} />
}
