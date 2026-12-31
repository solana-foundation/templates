'use client'

import { useEffect, useState, type ReactNode } from 'react'
import type { PanelError, PanelState } from '@/lib/view-types'

interface PanelProps<T> {
  id: string
  title: string
  state: PanelState<T>
  /** Shown while loading: how many grey rows. */
  rows?: number
  aside?: ReactNode
  isEmpty?: (data: T) => boolean
  empty?: ReactNode
  onRetry: () => void
  children: (data: T) => ReactNode
}

/** The frame that every block of the page shares: a title, and one of loading, error, empty or content. */
export function Panel<T>({ id, title, state, rows = 6, aside, isEmpty, empty, onRetry, children }: PanelProps<T>) {
  return (
    <section className={`panel panel-${id}`} aria-labelledby={`${id}-title`} aria-busy={state.status === 'loading'}>
      <div className="panel-head">
        <h2 id={`${id}-title`}>{title}</h2>
        {aside}
      </div>
      {state.status === 'loading' && <Skeleton rows={rows} />}
      {state.status === 'error' && <ErrorMessage error={state.error} onRetry={onRetry} />}
      {state.status === 'ready' && (
        <>
          {state.refreshError && <RefreshFailed loadedAt={state.loadedAt} />}
          {isEmpty?.(state.data) ? <div className="message">{empty}</div> : children(state.data)}
        </>
      )}
    </section>
  )
}

/** Shown above data that is still there although a newer request failed. */
export function RefreshFailed({ loadedAt }: { loadedAt: string }) {
  return (
    <p className="refresh-failed" role="status">
      The last refresh failed. This is from {loadedAt.slice(11, 19)} UTC.
    </p>
  )
}

function Skeleton({ rows }: { rows: number }) {
  return (
    <div className="skeleton">
      <span className="sr-only">Loading</span>
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} style={{ width: `${92 - ((i * 17) % 34)}%` }} />
      ))}
    </div>
  )
}

const MESSAGES: Record<PanelError['kind'], { title: string; help: string; canRetry: boolean }> = {
  no_key_access: {
    title: 'The API key was not accepted',
    help: 'Check MADEONSOL_API_KEY in .env.local, then restart the server.',
    canRetry: false,
  },
  plan: {
    title: 'Not included in your API plan',
    help: 'The free plan covers the price and the known traders. Candles, trades, holders and risk checks start at the Pro plan.',
    canRetry: false,
  },
  not_found: {
    title: 'Nothing found for this address',
    help: 'Check that it is the address of a token, not of a wallet.',
    canRetry: false,
  },
  bad_request: {
    title: 'This address cannot be used here',
    help: 'Check that it is the address of a token, not of a wallet.',
    canRetry: false,
  },
  rate_limited: { title: 'Too many requests', help: 'The request limit is reached.', canRetry: true },
  unavailable: { title: 'The data did not load', help: 'The data source could not answer.', canRetry: true },
  network: { title: 'The data did not load', help: 'The data source could not be reached.', canRetry: true },
}

/** Keeps automatic retries from piling up when the daily limit is gone. */
const LONGEST_COUNTDOWN = 120

export function ErrorMessage({ error, onRetry }: { error: PanelError; onRetry: () => void }) {
  const { title, help, canRetry } = MESSAGES[error.kind]
  const wait = error.kind === 'rate_limited' ? error.retryAfterSeconds : null
  return (
    <div className="message" role="alert">
      <p className="message-title">{title}</p>
      <p>
        {help}
        {wait !== null && wait <= LONGEST_COUNTDOWN && <Countdown key={wait} seconds={wait} onDone={onRetry} />}
        {wait !== null && wait > LONGEST_COUNTDOWN && ' It opens again later today.'}
      </p>
      {canRetry && (
        <button type="button" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  )
}

function Countdown({ seconds, onDone }: { seconds: number; onDone: () => void }) {
  const [left, setLeft] = useState(seconds)
  useEffect(() => {
    if (left <= 0) {
      onDone()
      return
    }
    // The count waits while nobody looks at the page.
    const timer = setInterval(() => !document.hidden && setLeft(left - 1), 1000)
    return () => clearInterval(timer)
  }, [left, onDone])
  // Hidden from screen readers: a number that changes every second would be read out every second.
  return <span aria-hidden="true"> Trying again in {left} s.</span>
}
