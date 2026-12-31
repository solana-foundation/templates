import { priceParts, UNKNOWN } from '@/lib/format'

/** A dollar price. Leading zeros of very small prices become one small number, see `priceParts`. */
export function Price({ value }: { value: number | null }) {
  if (value === null) return <span className="unknown">{UNKNOWN}</span>
  const { lead, zeros, digits, plain } = priceParts(value)
  if (zeros === 0) return <span className="price">${lead}</span>
  return (
    <span className="price" title={`$${plain}`}>
      <span aria-hidden="true">
        ${lead}
        <sub>{zeros}</sub>
        {digits}
      </span>
      <span className="sr-only">${plain}</span>
    </span>
  )
}
