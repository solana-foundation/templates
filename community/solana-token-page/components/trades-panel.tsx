import type { CSSProperties } from 'react'
import { formatAge, formatAmount, UNKNOWN } from '@/lib/format'
import type { PanelState, TradeTape } from '@/lib/view-types'
import { Panel } from './panel'
import { Price } from './price'
import { EventAge, Trader } from './trader'

interface Props {
  now: string
  state: PanelState<TradeTape>
  /** Wallet address to name, for the wallets that belong to known traders. */
  knownNames: ReadonlyMap<string, string>
  onRetry: () => void
}

export function TradesPanel({ now, state, knownNames, onRetry }: Props) {
  return (
    <Panel
      id="trades"
      title="Latest trades"
      state={state}
      rows={14}
      onRetry={onRetry}
      isEmpty={(tape) => tape.trades.length === 0}
      empty={<p>No trades are recorded for this token.</p>}
    >
      {({ unit, trades }) => {
        const largest = Math.max(...trades.map((t) => t.amount ?? 0))
        return (
          <div className="scroll" tabIndex={0} role="region" aria-label="Latest trades, newest first">
            <table>
              <thead>
                <tr>
                  <th scope="col">Side</th>
                  <th scope="col" className="right">
                    {unit}
                  </th>
                  <th scope="col" className="right">
                    Price
                  </th>
                  <th scope="col">Trader</th>
                  <th scope="col" className="right">
                    Age
                  </th>
                </tr>
              </thead>
              <tbody>
                {trades.map((t) => {
                  const amount = formatAmount(t.amount)
                  // Square root: otherwise one large trade makes every other bar invisible.
                  const fill = t.amount && largest > 0 ? Math.sqrt(t.amount / largest) * 100 : 0
                  return (
                    <tr key={t.id} className={t.side} style={{ '--fill': `${fill.toFixed(1)}%` } as CSSProperties}>
                      <td className="side">{t.side === 'buy' ? 'Buy' : 'Sell'}</td>
                      <td className={amount === UNKNOWN ? 'right unknown' : 'right size'}>{amount}</td>
                      <td className="right">
                        <Price value={t.priceUsd} />
                      </td>
                      <td>
                        <Trader wallet={t.trader} name={knownNames.get(t.trader) ?? null} />
                      </td>
                      <td className="right age">
                        <EventAge age={formatAge(t.at, now)} at={t.at} txUrl={t.txUrl} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )
      }}
    </Panel>
  )
}
