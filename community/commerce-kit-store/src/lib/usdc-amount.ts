export function usdcMinorUnits(amount: number): bigint {
  const minorUnits = Math.round(amount * 1_000_000)
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isSafeInteger(minorUnits) || minorUnits <= 0) {
    throw new Error('Enter a positive USDC amount within the supported range.')
  }
  return BigInt(minorUnits)
}
