'use client'

import { useMemo, type ReactNode } from 'react'
import { TIMEFRAMES, type PanelError, type PanelKey, type PanelStates, type Timeframe } from '@/lib/view-types'
import { HoldersPanel } from './holders-panel'
import { KnownPanel } from './known-panel'
import { ErrorMessage, Panel } from './panel'
import { PriceChart } from './price-chart'
import { RiskPanel } from './risk-panel'
import { TokenHeader } from './token-header'
import { AddressForm, TopBar } from './top-bar'
import { TradesPanel } from './trades-panel'

interface Props {
  mint: string
  sample: boolean
  panels: PanelStates
  /** ISO time that the ages on the page are counted from. */
  now: string
  timeframe: Timeframe
  onTimeframe: (timeframe: Timeframe) => void
  onRetry: (panel: PanelKey) => void
  /** The refresh controls; they belong to whoever loads the data. */
  controls?: ReactNode
}

/** If one of these happens to the token itself, every panel would repeat the same message. */
const STOPS_THE_PAGE: readonly PanelError['kind'][] = ['no_key_access', 'not_found', 'bad_request']

/** The whole token page as a function of its data. It loads nothing itself. */
export function TokenView({ mint, sample, panels, now, timeframe, onTimeframe, onRetry, controls }: Props) {
  const { overview, candles, trades, known, risk, holders } = panels
  const knownNames = useMemo(
    () =>
      new Map(
        known.status === 'ready' ? known.data.trades.flatMap((t) => (t.name ? [[t.wallet, t.name] as const] : [])) : [],
      ),
    [known],
  )
  const topBar = (
    <TopBar sample={sample}>
      <AddressForm value={sample ? undefined : mint} />
    </TopBar>
  )

  if (overview.status === 'error' && STOPS_THE_PAGE.includes(overview.error.kind)) {
    return (
      <div className="page">
        {topBar}
        <main className="page-message">
          {sample ? (
            <div className="message" role="alert">
              <p className="message-title">The sample data covers one token</p>
              <p>Set MADEONSOL_API_KEY in .env.local and restart the server to open this one.</p>
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/">Open the sample token</a>
            </div>
          ) : (
            <ErrorMessage error={overview.error} onRetry={() => onRetry('overview')} />
          )}
        </main>
      </div>
    )
  }

  return (
    <div className="page">
      {topBar}
      <main>
        <TokenHeader mint={mint} state={overview} sample={sample} now={now} />
        {overview.status === 'error' && <ErrorMessage error={overview.error} onRetry={() => onRetry('overview')} />}
        <div className="grid">
          <Panel
            id="candles"
            title="Price chart"
            state={candles}
            rows={9}
            onRetry={() => onRetry('candles')}
            isEmpty={(series) => series.candles.length === 0}
            empty={<p>There are no {timeframe} candles for this token. Choose another candle length.</p>}
            aside={
              // The sample holds one candle length. Buttons that do nothing would be worse than none.
              sample ? (
                <p className="fixed-timeframe">5m candles</p>
              ) : (
                <div className="timeframes" role="group" aria-label="Candle length">
                  {TIMEFRAMES.map((tf) => (
                    <button key={tf} type="button" aria-pressed={tf === timeframe} onClick={() => onTimeframe(tf)}>
                      {tf}
                    </button>
                  ))}
                </div>
              )
            }
          >
            {(series) => (
              <PriceChart
                candles={series.candles}
                timeframe={series.timeframe}
                known={known.status === 'ready' ? known.data : null}
              />
            )}
          </Panel>
          <TradesPanel now={now} state={trades} knownNames={knownNames} onRetry={() => onRetry('trades')} />
          <KnownPanel now={now} state={known} onRetry={() => onRetry('known')} />
          <RiskPanel state={risk} onRetry={() => onRetry('risk')} />
          <HoldersPanel state={holders} onRetry={() => onRetry('holders')} />
        </div>
      </main>
      <footer>
        {controls}
        <p>
          Unknown values are shown as unknown, never as zero. Nothing on this page is advice to buy or sell.
          {!sample && (
            <>
              {' '}
              <a href="https://madeonsol.com">Powered by MadeOnSol</a>
            </>
          )}
        </p>
      </footer>
    </div>
  )
}
