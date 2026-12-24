import { connection } from 'next/server'
import { HoldingsCard } from '@/components/holdings-card'
import { QuoteCard } from '@/components/quote-card'
import { hasKey } from '@/lib/carbium'

export default async function Home() {
  await connection() // read the key when the page is asked for, not when it is built
  return (
    <main className="mx-auto max-w-4xl px-6 py-10">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-black tracking-tight">Carbium Quote</h1>
        <span className="rounded-full border border-amber-600/40 bg-amber-500/10 px-3 py-1 text-xs font-medium whitespace-nowrap text-amber-800 dark:text-amber-300">
          Mainnet, real funds
        </span>
      </div>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
        Get a quote and its route through Carbium. The app builds one unsigned transaction, checks its signer and
        amounts and simulates it on a second RPC. Your wallet signs and sends it.
      </p>
      <div className="mt-8 grid items-start gap-4 sm:grid-cols-2">
        <QuoteCard />
        <HoldingsCard hasKey={hasKey()} />
      </div>
    </main>
  )
}
