import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { groupByCandle } from '@/components/price-chart'
import { nextState } from '@/components/token-page'
import { TokenView } from '@/components/token-view'
import { StartView } from '@/components/start-screen'
import * as n from '@/lib/server/normalize'
import type { PanelError, PanelStates } from '@/lib/view-types'

const MINT = 'So11111111111111111111111111111111111111112'
const AT = '2026-12-31T12:00:00Z'
const ready = <T,>(data: T) => ({ status: 'ready' as const, data, loadedAt: AT })
const failed = (kind: PanelError['kind'], retryAfterSeconds: number | null = null) => ({
  status: 'error' as const,
  error: { kind, retryAfterSeconds },
})
const nothing = () => {}
const options = { linkTransactions: true }

const unknownEverywhere: PanelStates = {
  overview: ready(n.normalizeOverview({ token: {} }, MINT)),
  candles: ready(n.normalizeCandles({ timeframe: '5m', candles: [] }, '5m')),
  trades: ready(
    n.normalizeTrades(
      { trades: [{ tx_signature: 's', wallet_address: MINT, action: 'sell', traded_at: AT }] },
      options,
    ),
  ),
  known: ready(
    n.normalizeKnownTrades({ trades: [{ wallet: MINT, action: 'buy', traded_at: AT, kol_name: 'Harbor' }] }, options),
  ),
  risk: ready(n.normalizeRisk({ factors: [] })),
  holders: ready(n.normalizeHolders({ holders: [{ owner: MINT }] })),
}

const render = (panels: PanelStates, sample = false) =>
  renderToStaticMarkup(
    <TokenView
      now={AT}
      mint={MINT}
      sample={sample}
      panels={panels}
      timeframe="5m"
      onTimeframe={nothing}
      onRetry={nothing}
    />,
  )
const text = (html: string) => html.replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ')

it('writes "unknown" where the API knows nothing, and never a zero', () => {
  const page = text(render(unknownEverywhere))
  expect(page.match(/unknown/g)?.length).toBeGreaterThan(12)
  expect(page).not.toMatch(/\$0|\b0 holders|0\.00%|NaN|undefined|null/)
})

it('names a known trader in the list of all trades', () => {
  const tape = render(unknownEverywhere).split('aria-labelledby="trades-title"')[1].split('</section>')[0]
  expect(text(tape)).toContain('Harbor')
})

it('shows each error in its own panel and keeps the others', () => {
  const page = text(
    render({
      ...unknownEverywhere,
      candles: failed('plan'),
      trades: failed('rate_limited', 42),
      risk: failed('unavailable'),
      holders: failed('rate_limited', 30_000),
    }),
  )
  expect(page).toContain('Not included in your API plan')
  expect(page).toContain('Trying again in 42 s.')
  expect(page).toContain('The data did not load')
  expect(page).toContain('It opens again later today.')
  expect(page).toContain('Known traders')
})

it('says it once when the key does not work', () => {
  const page = text(
    render({ ...unknownEverywhere, overview: failed('no_key_access'), trades: failed('no_key_access') }),
  )
  expect(page.match(/The API key was not accepted/g)).toHaveLength(1)
})

it('says that the price is old when its refresh failed', () => {
  const overview = {
    ...unknownEverywhere.overview,
    refreshError: { kind: 'network' as const, retryAfterSeconds: null },
  }
  expect(text(render({ ...unknownEverywhere, overview } as PanelStates))).toContain(
    'The last refresh failed. This is from 12:00:00 UTC.',
  )
})

it('gives screen readers no made-up number while loading', () => {
  const loading = { status: 'loading' as const }
  const html = render({
    overview: loading,
    candles: loading,
    trades: loading,
    known: loading,
    risk: loading,
    holders: loading,
  })
  expect(text(html.replaceAll(/<span class="bone" aria-hidden="true">[^<]*<\/span>/g, ''))).not.toMatch(/\$|%/)
})

it('marks sample data twice: above the page and next to the price', () => {
  const page = text(render(unknownEverywhere, true))
  expect(page).toContain('Sample data.')
  expect(page).toContain('Sample ')
  expect(text(render(unknownEverywhere))).not.toContain('Sample')
})

it('keeps the last good data when a refresh fails', () => {
  const failure = { ok: false as const, error: { kind: 'network' as const, retryAfterSeconds: null } }
  expect(nextState(ready(1), failure)).toMatchObject({ status: 'ready', data: 1, refreshError: { kind: 'network' } })
  expect(nextState({ status: 'loading' }, failure).status).toBe('error')
  expect(nextState({ ...ready(1), refreshError: failure.error }, { ok: true, data: 2, loadedAt: AT })).toEqual(ready(2))
})

it('puts trades of known traders in the candle that contains them', () => {
  const candle = { open: 1, high: 1, low: 1, close: 1, volumeUsd: 1 }
  const start = Date.parse('2026-12-31T11:55:00Z') / 1000
  const trade = { id: '1', name: 'Harbor', wallet: MINT, side: 'buy' as const, amount: 1, marketCapUsd: 1, txUrl: null }
  const groups = groupByCandle(
    [{ ...candle, time: start }],
    [
      { ...trade, at: '2026-12-31T11:59:59Z' },
      { ...trade, at: '2026-12-31T12:00:00Z' },
    ],
    '5m',
  )
  expect([...groups].map(([time, trades]) => [time, trades.length])).toEqual([[start, 1]])
})

it('credits the data provider on the start screen when it shows live data', () => {
  const start = (sample: boolean) =>
    renderToStaticMarkup(
      <StartView sample={sample} rejected={null} active={{ status: 'loading' }} onRetry={() => {}} />,
    )
  expect(start(false)).toContain('<a href="https://madeonsol.com">Powered by MadeOnSol</a>')
  expect(start(true)).not.toContain('Powered by')
})
