import type { CSSProperties } from 'react'
import { formatCount, formatPct, UNKNOWN } from '@/lib/format'
import type { Holders, PanelState } from '@/lib/view-types'
import { Panel } from './panel'
import { Trader } from './trader'

export function HoldersPanel({ state, onRetry }: { state: PanelState<Holders>; onRetry: () => void }) {
  return (
    <Panel
      id="holders"
      title="Largest holders"
      state={state}
      rows={10}
      onRetry={onRetry}
      isEmpty={(holders) => holders.rows.length === 0}
      empty={<p>No holders are listed for this token.</p>}
    >
      {({ count, top10Pct, rows, setAside, complete }) => {
        const largest = Math.max(...rows.map((r) => r.pct ?? 0))
        return (
          <>
            <p className="panel-summary">
              {count === null ? 'The number of holders is unknown.' : `${formatCount(count)} holders in total.`}{' '}
              {top10Pct === null
                ? 'The share of the top 10 is unknown.'
                : `The top 10 hold ${formatPct(top10Pct)} of the circulating supply.`}
              {!complete && ' Only the largest accounts could be read for this token, so holders can be missing.'}
            </p>
            <ol className="holders">
              {rows.map((row) => (
                <li
                  key={row.owner}
                  style={{ '--fill': `${row.pct && largest > 0 ? (row.pct / largest) * 100 : 0}%` } as CSSProperties}
                >
                  <span className="rank">{row.rank}</span>
                  <Trader wallet={row.owner} name={row.name} />
                  <span className="labels">{row.labels.join(', ')}</span>
                  <span className={row.pct === null ? 'share unknown' : 'share'}>{formatPct(row.pct)}</span>
                </li>
              ))}
            </ol>
            <dl className="set-aside">
              {setAside.map(({ label, pct }) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd className={formatPct(pct) === UNKNOWN ? 'unknown' : undefined}>{formatPct(pct)}</dd>
                </div>
              ))}
            </dl>
          </>
        )
      }}
    </Panel>
  )
}
