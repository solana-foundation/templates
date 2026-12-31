import { StartScreen } from '@/components/start-screen'
import { TokenPage } from '@/components/token-page'
import { isSolanaAddress } from '@/lib/address'
import { SAMPLE_MINT } from '@/lib/sample'
import { apiKey } from '@/lib/server/madeonsol'

export default async function Page({ searchParams }: { searchParams: Promise<{ mint?: string | string[] }> }) {
  const { mint } = await searchParams
  // Only this yes or no goes to the browser, never the key.
  const sample = apiKey() === null
  const asked = typeof mint === 'string' ? mint.trim() : ''
  const address = asked || (sample ? SAMPLE_MINT : '')
  if (!isSolanaAddress(address)) return <StartScreen sample={sample} rejected={address || null} />
  return <TokenPage key={address} mint={address} sample={sample} />
}
