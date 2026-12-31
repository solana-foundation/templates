'use client'

import {
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  HistogramSeries,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { formatAmount, formatCandleTime, formatPriceText, formatUsd } from '@/lib/format'
import type { Candle, KnownTrades, Timeframe } from '@/lib/view-types'
import { Price } from './price'

type KnownTrade = KnownTrades['trades'][number]

const SECONDS: Record<Timeframe, number> = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14_400, '1d': 86_400 }

/** Puts each trade of a known trader in the candle that contains it. Trades outside the candles are left out. */
export function groupByCandle(candles: Candle[], trades: KnownTrade[], timeframe: Timeframe) {
  const starts = new Set(candles.map((c) => c.time))
  const groups = new Map<number, KnownTrade[]>()
  for (const trade of trades) {
    const seconds = Date.parse(trade.at) / 1000
    const start = Math.floor(seconds / SECONDS[timeframe]) * SECONDS[timeframe]
    if (starts.has(start)) groups.set(start, [...(groups.get(start) ?? []), trade])
  }
  return groups
}

interface Props {
  candles: Candle[]
  timeframe: Timeframe
  known: KnownTrades | null
}

/** What the drawing effects share: the chart, its two series, and its colours, which come from the CSS. */
function createPriceChart(element: HTMLElement) {
  const css = getComputedStyle(element)
  const color = (name: string) => css.getPropertyValue(name).trim()
  const line = color('--line')
  const chart = createChart(element, {
    autoSize: true,
    layout: {
      background: { type: ColorType.Solid, color: 'transparent' },
      textColor: color('--soft'),
      fontFamily: css.fontFamily,
      fontSize: 12,
      // Lightweight Charts asks for a visible credit to TradingView. Keep this on, or place the link elsewhere.
      attributionLogo: true,
    },
    grid: { vertLines: { visible: false }, horzLines: { color: color('--grid') } },
    rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.08, bottom: 0.24 } },
    timeScale: { borderColor: line, secondsVisible: false, rightOffset: 3 },
    crosshair: {
      vertLine: { color: line, labelBackgroundColor: line },
      horzLine: { color: line, labelBackgroundColor: line },
    },
    // The page keeps scrolling under one finger or the mouse wheel; the chart moves sideways only.
    handleScroll: { vertTouchDrag: false, mouseWheel: false },
    handleScale: { mouseWheel: false },
  })
  const prices = chart.addSeries(CandlestickSeries, {
    upColor: color('--buy'),
    downColor: color('--sell'),
    wickUpColor: color('--buy'),
    wickDownColor: color('--sell'),
    borderVisible: false,
  })
  const volume = chart.addSeries(HistogramSeries, {
    priceScaleId: '',
    priceFormat: { type: 'volume' },
    lastValueVisible: false,
    priceLineVisible: false,
  })
  volume.priceScale().applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } })
  return { chart, prices, volume, markers: createSeriesMarkers<Time>(prices, []), color }
}

export function PriceChart({ candles, timeframe, known }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const drawing = useRef<ReturnType<typeof createPriceChart> | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const groups = useMemo(() => groupByCandle(candles, known?.trades ?? [], timeframe), [candles, known, timeframe])

  useEffect(() => {
    if (!container.current) return
    const created = createPriceChart(container.current)
    created.chart.subscribeCrosshairMove(({ time }) => setSelected(typeof time === 'number' ? time : null))
    drawing.current = created
    return () => {
      drawing.current = null
      created.chart.remove()
    }
  }, [])

  useEffect(() => {
    if (!drawing.current) return
    const { prices, volume, color } = drawing.current
    const last = candles.at(-1)?.close || 1
    prices.applyOptions({
      priceFormat: {
        type: 'custom',
        formatter: formatPriceText,
        // Four digits of the price itself, so that tokens far below a cent still get useful axis steps.
        minMove: 10 ** (Math.floor(Math.log10(last)) - 3),
      },
    })
    prices.setData(candles.map((c) => ({ ...c, time: c.time as UTCTimestamp })))
    volume.setData(
      candles.map((c) => ({
        time: c.time as UTCTimestamp,
        // Without a value the bar is left out. Unknown volume is not zero volume.
        ...(c.volumeUsd === null ? {} : { value: c.volumeUsd }),
        color: color(c.close >= c.open ? '--buy-bar' : '--sell-bar'),
      })),
    )
  }, [candles])

  // Only when another candle length opens, so a refresh never moves a chart that someone is looking at.
  const count = candles.length
  useEffect(() => {
    if (!drawing.current || !container.current) return
    const timeScale = drawing.current.chart.timeScale()
    timeScale.applyOptions({ timeVisible: timeframe !== '1d' })
    // About 8 pixels per candle: all of them at once would be unreadable on a phone.
    const visible = Math.min(count, Math.max(40, Math.round(container.current.clientWidth / 8)))
    timeScale.setVisibleLogicalRange({ from: count - visible, to: count + 2 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeframe])

  useEffect(() => {
    if (!drawing.current) return
    const { markers, color } = drawing.current
    markers.setMarkers(
      [...groups]
        .sort(([a], [b]) => a - b)
        .flatMap(([time, trades]) =>
          (['buy', 'sell'] as const).flatMap((side): SeriesMarker<Time>[] => {
            const amount = trades.filter((t) => t.side === side).length
            if (amount === 0) return []
            return [
              {
                time: time as UTCTimestamp,
                position: side === 'buy' ? 'belowBar' : 'aboveBar',
                shape: 'circle',
                color: color('--known'),
                text: amount > 1 ? String(amount) : undefined,
              },
            ]
          }),
        ),
    )
  }, [groups])

  /** Left and right walk through the candles, Escape goes back to the latest one. */
  const onKeyDown = (event: KeyboardEvent) => {
    if (!drawing.current) return
    const { chart, prices } = drawing.current
    if (event.key === 'Escape') {
      chart.clearCrosshairPosition()
      setSelected(null)
      return
    }
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!step) return
    event.preventDefault()
    const now = candles.findIndex((c) => c.time === selected)
    const index = Math.min(count - 1, Math.max(0, (now === -1 ? count - 1 : now) + step))
    const candle = candles[index]
    const range = chart.timeScale().getVisibleLogicalRange()
    if (range && (index < range.from || index > range.to)) {
      const shift = index < range.from ? index - range.from : index - range.to
      chart.timeScale().setVisibleLogicalRange({ from: range.from + shift, to: range.to + shift })
    }
    chart.setCrosshairPosition(candle.close, candle.time as UTCTimestamp, prices)
    setSelected(candle.time)
  }

  const shown = candles.find((c) => c.time === selected) ?? candles.at(-1)
  const shownTrades = shown ? (groups.get(shown.time) ?? []) : []

  return (
    <figure className="chart">
      {shown && (
        <figcaption>
          <dl className="readout" aria-live={selected === null ? 'off' : 'polite'}>
            <div>
              <dt>{timeframe === '1d' ? 'Day' : 'Time'}</dt>
              <dd>{formatCandleTime(shown.time, timeframe)}</dd>
            </div>
            {(['open', 'high', 'low', 'close'] as const).map((key) => (
              <div key={key}>
                <dt>{key[0].toUpperCase() + key.slice(1)}</dt>
                <dd>
                  <Price value={shown[key]} />
                </dd>
              </div>
            ))}
            <div>
              <dt>Volume</dt>
              <dd className={shown.volumeUsd === null ? 'unknown' : undefined}>{formatUsd(shown.volumeUsd)}</dd>
            </div>
          </dl>
          <p className="chart-note">
            {shownTrades.length > 0 ? (
              <>
                <span className="known-mark" aria-hidden="true" />{' '}
                {shownTrades
                  .slice(0, 3)
                  .map(
                    (t) =>
                      `${t.name ?? 'Unnamed'} ${t.side === 'buy' ? 'bought' : 'sold'} ${formatAmount(t.amount)} ${known?.unit}`,
                  )
                  .join(', ')}
                {shownTrades.length > 3 && ` and ${shownTrades.length - 3} more`}
              </>
            ) : groups.size > 0 ? (
              <>
                <span className="known-mark" aria-hidden="true" /> A known trader bought (below the candle) or sold
                (above)
              </>
            ) : null}
          </p>
        </figcaption>
      )}
      <div
        className="chart-canvas"
        ref={container}
        role="group"
        tabIndex={0}
        aria-label="Candle chart. The left and right arrow keys select a candle; its values are written above the chart."
        onKeyDown={onKeyDown}
      />
    </figure>
  )
}
