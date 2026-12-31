import type { ReactNode } from 'react'

/** A plain GET form, so it also works before the JavaScript has loaded. */
export function AddressForm({ value, autoFocus }: { value?: string; autoFocus?: boolean }) {
  return (
    <form className="address-form" action="/" method="get" role="search">
      <label htmlFor="mint">Token address</label>
      <input
        id="mint"
        name="mint"
        type="text"
        required
        // Shape only: 32 to 44 base58 characters.
        pattern="\s*[1-9A-HJ-NP-Za-km-z]{32,44}\s*"
        title="A Solana token address has 32 to 44 letters and digits"
        placeholder="Paste a Solana token address"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        defaultValue={value}
        autoFocus={autoFocus}
      />
      <button type="submit">Open token</button>
    </form>
  )
}

export function TopBar({ sample, children }: { sample: boolean; children?: ReactNode }) {
  return (
    <>
      {sample && (
        <p className="sample-notice">
          <strong>Sample data.</strong> This token and every number on the page are made up. Set{' '}
          <code>MADEONSOL_API_KEY</code> in <code>.env.local</code> and restart to open real tokens.
        </p>
      )}
      <header className="top-bar">
        {/* A full page load on purpose: it re-reads whether a key is set. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a className="home" href="/">
          Token page
        </a>
        {children}
      </header>
    </>
  )
}
