import 'server-only'

/**
 * A brake on how fast visitors can spend your API quota: per address and in total, per minute.
 *
 * It lives in memory, so every server instance has its own count, and a caller can lie about the address
 * unless your host overwrites `x-forwarded-for`. Before you put this page online for many people, use the
 * rate limiting of your host or a shared store.
 */
const WINDOW_MS = 60_000
export const PER_ADDRESS = 90
export const IN_TOTAL = 600

let windowStart = 0
let total = 0
const counts = new Map<string, number>()

/** Returns null when the request may go on, otherwise the number of seconds to wait. */
export function brake(address: string, now = Date.now()): number | null {
  if (now - windowStart >= WINDOW_MS) {
    windowStart = now
    total = 0
    counts.clear()
  }
  const count = (counts.get(address) ?? 0) + 1
  if (total >= IN_TOTAL || count > PER_ADDRESS) return Math.max(1, Math.ceil((windowStart + WINDOW_MS - now) / 1000))
  total += 1
  counts.set(address, count)
  return null
}
