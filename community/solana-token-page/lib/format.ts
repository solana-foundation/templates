/** Formatting. One rule: null is unknown. It is printed as "unknown", never as 0. */

export const UNKNOWN = 'unknown'

const compact = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

export const formatUsd = (value: number | null) => (value === null ? UNKNOWN : `$${compact.format(value)}`)

export const formatCount = (value: number | null) => (value === null ? UNKNOWN : integer.format(value))

export function formatPct(value: number | null, options: { signed?: boolean } = {}) {
  if (value === null) return UNKNOWN
  const size = Math.abs(value)
  if (size > 0 && size < 0.01) return `${value < 0 ? 'above -' : 'under '}0.01%`
  const text = `${size.toFixed(size >= 100 ? 0 : 2)}%`
  if (value < 0) return `-${text}`
  return options.signed && value > 0 ? `+${text}` : text
}

export function formatAmount(value: number | null) {
  if (value === null) return UNKNOWN
  const size = Math.abs(value)
  if (size >= 1000) return compact.format(value)
  if (size > 0 && size < 0.001) return 'under 0.001'
  return value.toFixed(size >= 100 ? 1 : 3)
}

export interface PriceParts {
  /** Everything before the skipped zeros, for example "0.0". */
  lead: string
  /** How many zeros follow the decimal point; 0 when none are skipped. */
  zeros: number
  /** The digits that matter. */
  digits: string
  /** The full number without exponent or shorthand, for screen readers and copying. */
  plain: string
}

/**
 * Many tokens trade far below a cent. 0.00004213 is written as 0.0 (4) 4213: the small number counts the
 * zeros after the decimal point.
 */
export function priceParts(price: number): PriceParts {
  // Round to four digits before counting zeros: 0.0000999999 becomes 0.0001, which has one zero less.
  const value = price < 1 ? Number(price.toPrecision(4)) : price
  if (value === 0) return { lead: '0', zeros: 0, digits: '', plain: '0' }
  if (value >= 1) {
    const plain = value.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: value >= 1000 ? 2 : 4,
    })
    return { lead: plain, zeros: 0, digits: '', plain }
  }
  const exponent = Math.floor(Math.log10(value))
  const zeros = -exponent - 1
  const plain = value.toFixed(Math.min(100, zeros + 4))
  const digits = plain.slice(2 + zeros)
  if (zeros < 4) return { lead: plain, zeros: 0, digits: '', plain }
  return { lead: '0.0', zeros, digits, plain }
}

const SUBSCRIPT = '₀₁₂₃₄₅₆₇₈₉'
const subscript = (n: number) => [...String(n)].map((d) => SUBSCRIPT[Number(d)]).join('')

/** The same price as one string, for the chart axis, which cannot hold HTML. */
export function formatPriceText(value: number) {
  if (value < 0) return ''
  const { lead, zeros, digits } = priceParts(value)
  return zeros ? `${lead}${subscript(zeros)}${digits}` : lead
}

export const shortAddress = (address: string) =>
  address.length > 12 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address

/** How long before `now` something happened: "12s", "4m", "3h", "2d". */
export function formatAge(at: string | null, now: string) {
  if (at === null) return UNKNOWN
  const seconds = Math.round((Date.parse(now) - Date.parse(at)) / 1000)
  if (!Number.isFinite(seconds)) return UNKNOWN
  if (seconds < 60) return `${Math.max(0, seconds)}s`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h`
  return `${Math.floor(seconds / 86_400)}d`
}

/** Start of a candle in UTC, like the axis of the chart: "31 Dec 11:55", or "31 Dec" for a day. */
export function formatCandleTime(seconds: number, timeframe: string) {
  return new Date(seconds * 1000).toLocaleString('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    ...(timeframe === '1d' ? {} : { hour: '2-digit', minute: '2-digit' }),
  })
}
