import { formatAge, formatAmount, formatUsd, UNKNOWN } from '@/lib/format'
import type { KnownTrades, PanelState } from '@/lib/view-types'
import { Panel } from './panel'
import { EventAge, Trader } from './trader'

export function KnownPanel({
  now,
  state,
  onRetry,
}: {
  now: string
  state: PanelState<KnownTrades>
  onRetry: () => void
}) {
  return (
    <Panel
      id="known"
      title="Known traders"
      state={state}
      onRetry={onRetry}
      isEmpty={(known) => known.trades.length === 0}
      empty={<p>No trades by known traders are recorded for this token.</p>}
    >
      {({ unit, trades, delayMinutes }) => {
        const people = new Set(trades.map((t) => t.wallet)).size
        const buys = trades.filter((t) => t.side === 'buy').length
        return (
          <>
            <p className="panel-summary">
              {people} {people === 1 ? 'trader' : 'traders'}, {buys} {buys === 1 ? 'buy' : 'buys'} and{' '}
              {trades.length - buys} {trades.length - buys === 1 ? 'sell' : 'sells'} in this list.
              {delayMinutes !== null && ` Your plan shows these ${delayMinutes} minutes late.`}
            </p>
            <div className="scroll" tabIndex={0} role="region" aria-label="Trades by known traders, newest first">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Trader</th>
                    <th scope="col">Side</th>
                    <th scope="col" className="right">
                      {unit}
                    </th>
                    <th scope="col" className="right">
                      At market cap
                    </th>
                    <th scope="col" className="right">
                      Age
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {trades.map((t) => {
                    const [amount, cap] = [formatAmount(t.amount), formatUsd(t.marketCapUsd)]
                    return (
                      <tr key={t.id} className={t.side}>
                        <td>
                          <Trader wallet={t.wallet} name={t.name ?? 'Unnamed'} />
                        </td>
                        <td className="side">{t.side === 'buy' ? 'Buy' : 'Sell'}</td>
                        <td className={amount === UNKNOWN ? 'right unknown' : 'right'}>{amount}</td>
                        <td className={cap === UNKNOWN ? 'right unknown' : 'right'}>{cap}</td>
                        <td className="right age">
                          <EventAge age={formatAge(t.at, now)} at={t.at} txUrl={t.txUrl} />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )
      }}
    </Panel>
  )
}
