const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

/** A cheap shape check, so that a typo never costs an API call. It does not prove that the token exists. */
export const isSolanaAddress = (value: unknown): value is string => typeof value === 'string' && BASE58.test(value)
