# carbium-quote-nextjs

**This app runs on Solana mainnet with real funds. There is no devnet for it.** Try it with a small amount, and read your wallet's prompt before you approve.

A Next.js app on `@solana/kit`. It gets a quote and its route from [Carbium](https://carbium.sh), builds one unsigned transaction for the visitor's own wallet, checks its signer and amounts, simulates it on a second RPC, and lets the wallet sign and send it.

It works with no key. With a free Carbium key it also lists what the connected wallet holds.

## Getting Started

```shell
npx -y create-solana-dapp@latest -t solana-foundation/templates/community/carbium-quote-nextjs
```

Then, in the new folder:

```shell
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and press **Get a quote**. A quote needs no wallet and no funds. To go further, connect a browser wallet that supports Wallet Standard and can sign and send.

You need Node.js 22.13 or newer in the 22 line, or 24 and up.

## The Optional Key

| Without a key                                        | With a key                                             |
| ---------------------------------------------------- | ------------------------------------------------------ |
| Quotes, routes and the unsigned transaction          | The same, plus the wallet's holdings with USD values   |
| 30 calls a minute per IP address, all visitors added | The rate of your plan (see [Costs](#costs-and-limits)) |

1. Sign in at [carbium.sh](https://carbium.sh). A free account comes with one key.
2. Turn on the free Quote plan under **MODULES**. This adds the `quote` scope to your key.
3. Under **KEYS**, copy the full key (`c_serv_...`). The app uses the `das` and `quote` scopes only, so you can remove the others.
4. Set it and restart the app:

```shell
cp .env.example .env   # then set CARBIUM_KEY in .env
```

| Variable         | Required | Purpose                                                                                                                                                                    |
| ---------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CARBIUM_KEY`    | no       | Carbium service key. Read by the server only, lists holdings.                                                                                                              |
| `SOLANA_RPC_URL` | no       | The RPC that simulates a transaction before the wallet opens. Read by the server only. Carbium's own is refused. Default: Solana's public endpoint, which is rate limited. |

## Wallet and Signing Boundaries

- **What the app can read:** the public address of the account you connect and, with a key, the public holdings of that address.
- **What needs your approval:** connecting the wallet, and every transaction. One click on **Review in my wallet** builds one unsigned transaction and opens one wallet prompt.
- **It cannot move funds by itself.** It holds no private key and never signs or sends. Your wallet does both, after you approve. If you reject the prompt, nothing is sent.
- **Nothing runs on its own.** The app does not repeat a quote, a transaction or a balance read on a timer.
- **What is checked before the wallet opens:** three things. If one of them fails, the page says why and the wallet never opens.
  1. The quote is for the pair you asked for, takes no more than your amount, and its minimum is within your slippage of its own expected output ([`lib/quote.ts`](lib/quote.ts)).
  2. The transaction's bytes: your wallet is the only signer, the router instruction carries the quote's input amount and minimum output, and there is no other instruction than a swap needs. This covers numbers and shapes only. The bytes do not show which token accounts or mints the router takes from and pays to ([`lib/quote.ts`](lib/quote.ts), [source of the check](https://github.com/carbium-sh/carbium-js/blob/sdk-v0.2.8/packages/sdk/src/swap-check.ts)).
  3. One simulation on another RPC than Carbium's: your wallet's balance of the output token rises by at least the minimum, its input token falls by no more than the quote says, and no other token of it falls. For SOL that leaves out the network fee, up to 0.001 SOL of rent for each account the transaction opens, whoever owns it, and, unless SOL is what you receive, up to 0.001 SOL for charges of the exchanges on the route. A loss of SOL within these passes ([`app/api/swap/route.ts`](app/api/swap/route.ts)). It is a check before you sign and has no part in how your wallet sends.
- **What the checks cannot promise:** a fair price. They hold the transaction to Carbium's quote, and nothing compares that quote with another source, so compare "You receive at least" with a price you trust. A simulation also shows one moment, and the chain moves on before you sign: read the balance changes in your wallet's own preview before you approve.
- **A quote lasts 30 seconds.** After that the button goes off and you get a new quote. Changing the amount or the direction drops the old quote.

### Revoking access

- **The wallet:** press **Disconnect** in the app, or remove the site from your wallet's list of connected sites. The app never asks for a standing approval or a delegate on chain.
- **The key:** revoke or rotate it under **KEYS** on [carbium.sh](https://carbium.sh). The old value is refused at once.

## Where to Look

| File                                                           | What it does                                                                                                                                  |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| [`components/quote-card.tsx`](components/quote-card.tsx)       | The flow: quote, 30 second limit, check, hand over to the wallet, link to the explorer                                                        |
| [`lib/quote.ts`](lib/quote.ts)                                 | The pair, the slippage, exact amounts, and the checks on the quote and the transaction                                                        |
| [`lib/wallet.ts`](lib/wallet.ts)                               | The kit client: `createClient().use(walletSigner({ chain: 'solana:mainnet' }))`                                                               |
| [`lib/carbium.ts`](lib/carbium.ts)                             | The only file that reads the key. Checks input and turns refusals into JSON                                                                   |
| [`lib/simulate.ts`](lib/simulate.ts)                           | One simulation on the RPC in `SOLANA_RPC_URL`                                                                                                 |
| [`lib/limit.ts`](lib/limit.ts)                                 | A small limit per IP address and in all, for the holdings and swap routes                                                                     |
| [`app/api/quote/route.ts`](app/api/quote/route.ts)             | `POST { inputMint, outputMint, amount }`: one quote (Carbium method `quote`)                                                                  |
| [`app/api/swap/route.ts`](app/api/swap/route.ts)               | `POST { quoteId, userPubkey, ... }` and four fields of the quote: one unsigned transaction for that wallet (Carbium method `swap`), simulated |
| [`app/api/portfolio/route.ts`](app/api/portfolio/route.ts)     | `GET ?owner=`: holdings and USD values (Carbium methods `getAssetsByOwner` and `prices`)                                                      |
| [`components/holdings-card.tsx`](components/holdings-card.tsx) | The holdings list, or how to turn it on                                                                                                       |

The browser talks to this app's own routes, and loads token logos from Carbium's token API at `tokens.carbium.io`, which needs no key. Each route takes the fields listed above and refuses any other field with HTTP 400.

To use another pair, edit `TOKENS` in `lib/quote.ts`. The slippage is `SLIPPAGE_BPS` in the same file, 50 (0.5%) by default.

## Costs and Limits

- Carbium takes a router fee of 0.05% inside the transaction. The page shows it, and the quoted amounts already include it.
- Your wallet also pays the network fee, the priority fee and the rent for any token account the transaction opens.
- Quotes, transaction builds and prices cost no credits. With no key they share 30 calls a minute per IP address, which on a deployed app is your server's address. The free Quote plan allows 10 a second per account.
- With a free key, all free callers on one network share 20 requests a second.
- Each transaction build makes one `simulateTransaction` call to the RPC in `SOLANA_RPC_URL`.
- One holdings read costs 1 credit for the assets. A free account gets 500,000 credits once and makes up to 3 such reads a second.
- Holdings show the first 1,000 assets, with USD values for the first tokens on the list. The page says when a list is cut. Compressed NFTs are not included.

The full reference is at [carbium.sh/skill.md](https://carbium.sh/skill.md).

## Deploying

The routes in `app/api` are public: anyone who can reach your app spends your key's budget, or the shared limit of your server's IP address. The holdings and swap routes answer 10 requests a minute per IP address and 60 in all ([`lib/limit.ts`](lib/limit.ts)). That is a small brake, not protection: it counts in one server's memory, a visitor can forge the address when no proxy of yours adds it, behind two proxies all visitors may count as one, and one visitor can use up the 60 for everyone. Quotes have no limit here, only Carbium's own. Before you share a link, put your own sign-in or rate limit in front of them.

Set `SOLANA_RPC_URL` to an RPC of your own, since the public endpoint may refuse a busy server. Without an answer from it, the app does not open the wallet.

Set `CARBIUM_KEY` in your host's environment settings, never in a variable that starts with `NEXT_PUBLIC_`. Next.js puts those in the browser bundle.
