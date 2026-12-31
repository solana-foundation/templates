'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  PANEL_KEYS,
  type ApiResult,
  type PanelData,
  type PanelKey,
  type PanelState,
  type PanelStates,
  type Timeframe,
} from '@/lib/view-types'
import { SAMPLE_NOW } from '@/lib/sample'
import { TokenView } from './token-view'

/** Every refresh costs two API calls (price and trades). Read "What it costs" in the README before you lower this. */
const REFRESH_SECONDS = 30

const LOADING: PanelStates = {
  overview: { status: 'loading' },
  candles: { status: 'loading' },
  trades: { status: 'loading' },
  known: { status: 'loading' },
  risk: { status: 'loading' },
  holders: { status: 'loading' },
}

async function fetchPanel<K extends PanelKey>(
  mint: string,
  panel: K,
  timeframe: Timeframe,
): Promise<ApiResult<PanelData[K]>> {
  try {
    const query = panel === 'candles' ? `?tf=${timeframe}` : ''
    const response = await fetch(`/api/token/${mint}/${panel}${query}`)
    // Errors have the same JSON shape as answers, so the status code adds nothing here.
    return (await response.json()) as ApiResult<PanelData[K]>
  } catch {
    return { ok: false, error: { kind: 'network', retryAfterSeconds: null } }
  }
}

/** A failed refresh keeps the last good data on screen. A failed first load shows the error. */
export function nextState<T>(previous: PanelState<T>, result: ApiResult<T>): PanelState<T> {
  if (result.ok) return { status: 'ready', data: result.data, loadedAt: result.loadedAt }
  if (previous.status === 'ready') return { ...previous, refreshError: result.error }
  return { status: 'error', error: result.error }
}

/** The moment that ages are counted from. It moves on by itself, so "12s" does not stay "12s" for an hour. */
function useNow(sample: boolean) {
  const [now, setNow] = useState(SAMPLE_NOW)
  useEffect(() => {
    if (sample) return
    const tick = () => setNow(new Date().toISOString())
    tick()
    const timer = setInterval(tick, 5000)
    return () => clearInterval(timer)
  }, [sample])
  return now
}

export function TokenPage({ mint, sample }: { mint: string; sample: boolean }) {
  const [panels, setPanels] = useState<PanelStates>(LOADING)
  const [timeframe, setTimeframe] = useState<Timeframe>('5m')
  const [autoRefresh, setAutoRefresh] = useState(!sample)
  const now = useNow(sample)
  const newest = useRef<Partial<Record<PanelKey, number>>>({})
  const pausedUntil = useRef(0)

  const load = useCallback(
    async (panel: PanelKey, tf: Timeframe = '5m') => {
      const id = (newest.current[panel] ?? 0) + 1
      newest.current[panel] = id
      const result = await fetchPanel(mint, panel, tf)
      // A slow answer to an older question, for example the candle length chosen before this one.
      if (newest.current[panel] !== id) return
      setPanels((now) => ({ ...now, [panel]: nextState(now[panel] as PanelState<unknown>, result) }))
      if (result.ok) return
      const { kind, retryAfterSeconds } = result.error
      // Several panels can be refused at once, each with its own waiting time. The longest one counts.
      const wait = retryAfterSeconds ?? (kind === 'rate_limited' ? 60 : 0)
      pausedUntil.current = Math.max(pausedUntil.current, Date.now() + wait * 1000)
      // On the free plan the refresh would spend the day's calls on the price alone, and a bad key stays bad.
      if (kind === 'plan' || kind === 'no_key_access') setAutoRefresh(false)
    },
    [mint],
  )

  useEffect(() => {
    // The page is empty until these answers arrive, so there is nothing to render twice.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    for (const panel of PANEL_KEYS) void load(panel)
  }, [load])

  useEffect(() => {
    if (!autoRefresh) return
    const timer = setInterval(() => {
      if (document.hidden || Date.now() < pausedUntil.current) return
      void load('overview')
      void load('trades')
    }, REFRESH_SECONDS * 1000)
    return () => clearInterval(timer)
  }, [autoRefresh, load])

  const retry = useCallback(
    (panel: PanelKey) => {
      setPanels((now) => ({ ...now, [panel]: { status: 'loading' } }))
      void load(panel, timeframe)
    },
    [load, timeframe],
  )

  const changeTimeframe = (tf: Timeframe) => {
    setTimeframe(tf)
    setPanels((now) => ({ ...now, candles: { status: 'loading' } }))
    void load('candles', tf)
  }

  return (
    <TokenView
      now={now}
      mint={mint}
      sample={sample}
      panels={panels}
      timeframe={timeframe}
      onTimeframe={changeTimeframe}
      onRetry={retry}
      controls={
        !sample && (
          <div className="refresh">
            <button type="button" onClick={() => PANEL_KEYS.forEach((panel) => void load(panel, timeframe))}>
              Refresh everything
            </button>
            <label>
              <input type="checkbox" checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)} />
              Refresh price and trades every {REFRESH_SECONDS} seconds
            </label>
          </div>
        )
      }
    />
  )
}
