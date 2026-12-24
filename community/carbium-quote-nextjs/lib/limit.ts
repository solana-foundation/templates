// A small brake for the routes that spend something of yours: credits (portfolio) or calls to your RPC (swap). It counts in
// this server's memory only. The address is the last entry of x-forwarded-for, the one your own proxy added: with no proxy
// in front a visitor can forge it, and behind two of them all visitors may share one. The limit for all visitors together
// caps what is spent then, and one visitor can use it up for everyone.
import 'server-only'
import { Refusal } from '@/lib/carbium'

const WINDOW_MS = 60_000
const PER_IP = 10
const ALL = 60

let windowStart = 0
let counts = new Map<string, number>()

export function limit(request: Request, route: string): void {
  const now = Date.now()
  if (now - windowStart >= WINDOW_MS) {
    windowStart = now
    counts = new Map()
  }
  const visitor = `${route} ${request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()}`
  const mine = counts.get(visitor) ?? 0
  const all = counts.get(route) ?? 0
  if (mine >= PER_IP || all >= ALL) throw new Refusal(429, 'Too many requests. Try again in a minute.')
  counts.set(visitor, mine + 1).set(route, all + 1)
}
