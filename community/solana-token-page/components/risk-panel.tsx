import type { CSSProperties } from 'react'
import type { CheckStatus, PanelState, Risk } from '@/lib/view-types'
import { Panel } from './panel'

const STATUS_WORDS: Record<CheckStatus, string> = {
  danger: 'Problem',
  warn: 'Warning',
  unknown: 'Unknown',
  ok: 'Passed',
  not_assessed: 'Not checked',
}

/** Each status has its own shape, so the list also reads without colour. */
const SHAPES: Record<CheckStatus, string> = {
  danger: 'M8 1.5 15 14H1Z',
  warn: 'M8 3.2 13.3 12.8H2.7Z',
  unknown: 'M5.6 6a2.4 2.4 0 1 1 3.6 2.1C8.3 8.6 8 9 8 9.9M8 12.4v.2',
  ok: 'M3 8.5 6.5 12 13 4.5',
  not_assessed: 'M3.5 8h9',
}

function Check({ check }: { check: Risk['checks'][number] }) {
  return (
    <li className={`check check-${check.status}`}>
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
        <path d={SHAPES[check.status]} />
      </svg>
      <div>
        <p className="check-label">
          <span className="sr-only">{STATUS_WORDS[check.status]}: </span>
          {check.label}
        </p>
        {check.detail && <p className="check-detail">{check.detail}</p>}
      </div>
    </li>
  )
}

const NEEDS_ATTENTION: readonly CheckStatus[] = ['danger', 'warn', 'unknown']

export function RiskPanel({ state, onRetry }: { state: PanelState<Risk>; onRetry: () => void }) {
  return (
    <Panel id="risk" title="Risk checks" state={state} rows={8} onRetry={onRetry}>
      {({ score, band, higherIs, complete, checks }) => {
        const open = checks.filter((c) => NEEDS_ATTENTION.includes(c.status))
        const passed = checks.filter((c) => c.status === 'ok')
        const skipped = checks.filter((c) => c.status === 'not_assessed')
        return (
          <>
            <div className="verdict">
              <p className="verdict-band">{band ?? 'unknown'}</p>
              <p className="verdict-score">
                {score === null ? 'No score.' : `Score ${score} of 100. Higher is ${higherIs}.`}
                {!complete && ' Some inputs could not be read, so the real risk can be higher.'}
              </p>
              {score !== null && (
                <div
                  className={`scale scale-${higherIs}`}
                  style={{ '--at': `${Math.min(100, Math.max(0, score))}%` } as CSSProperties}
                  aria-hidden="true"
                />
              )}
            </div>
            {open.length > 0 && (
              <ul className="checks">
                {open.map((c) => (
                  <Check key={c.key} check={c} />
                ))}
              </ul>
            )}
            {passed.length > 0 && (
              <details>
                <summary>
                  {passed.length} {passed.length === 1 ? 'check' : 'checks'} passed
                </summary>
                <ul className="checks">
                  {passed.map((c) => (
                    <Check key={c.key} check={c} />
                  ))}
                </ul>
              </details>
            )}
            {skipped.length > 0 && (
              <details>
                <summary>
                  {skipped.length} {skipped.length === 1 ? 'check' : 'checks'} skipped or not applicable
                </summary>
                <ul className="checks">
                  {skipped.map((c) => (
                    <Check key={c.key} check={c} />
                  ))}
                </ul>
              </details>
            )}
          </>
        )
      }}
    </Panel>
  )
}
