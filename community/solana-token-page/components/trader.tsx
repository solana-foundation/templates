import { shortAddress } from '@/lib/format'

/** A wallet. Known traders get their name and the yellow mark that the chart uses for them too. */
export function Trader({ wallet, name }: { wallet: string; name: string | null }) {
  if (!name) {
    return (
      <span className="wallet" title={wallet}>
        {shortAddress(wallet)}
      </span>
    )
  }
  return (
    <span className="known-name" title={`${name}, ${wallet}`}>
      <span className="known-mark" aria-hidden="true" />
      <span>{name}</span>
      <span className="sr-only"> (known trader)</span>
    </span>
  )
}

/** The age of an event, linked to its transaction when there is one. */
export function EventAge({ age, at, txUrl }: { age: string; at: string; txUrl: string | null }) {
  const time = (
    <time dateTime={at} title={at}>
      {age}
    </time>
  )
  if (!txUrl) return time
  return (
    <a
      href={txUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${age} ago, open transaction in Solana Explorer`}
    >
      {time}
    </a>
  )
}
