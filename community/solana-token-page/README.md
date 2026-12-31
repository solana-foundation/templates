# Solana Token Page

A Next.js page for one Solana token: price, candles, latest trades, largest holders, risk checks, and the moments when known traders bought or sold, marked in the chart.

It starts without an account or key, on bundled sample data. With an API key from [MadeOnSol](https://madeonsol.com/pricing) it opens any Solana token.

![The token page on sample data](screenshot.png)

## Quick start

Needs Node.js 22.12 or newer.

```shell
npx -y create-solana-dapp@latest -t gh:solana-foundation/templates/community/solana-token-page
cd <your-project>
npm run dev
```

Open <http://localhost:3000>. The token you see is made up, and the page says so.

For real tokens:

1. Create a key at [madeonsol.com/developer](https://madeonsol.com/developer).
2. Copy `.env.example` to `.env.local` and set `MADEONSOL_API_KEY`.
3. Restart, then paste a token address or pick one from the start screen.

## What each plan shows

| Part of the page                     | Free                      | Pro and up                      |
| ------------------------------------ | ------------------------- | ------------------------------- |
| Price, market cap, liquidity, volume | yes                       | yes                             |
| List of trades by known traders      | latest 20, 5 minutes late | latest 100                      |
| Candles, with known traders marked   | no                        | yes                             |
| Latest 50 trades                     | no                        | yes                             |
| Risk checks                          | no                        | yes                             |
| Largest holders                      | no                        | 10 on Pro, more on higher plans |

A part that your plan does not include says so in its own place. The rest of the page keeps working.

## What it costs in API calls

Opening a token uses 6 calls. After that the page asks for the price and the trades again every 30 seconds: 4 calls per minute, or 240 per hour. It stops while the tab is hidden, after an error about your plan or key, and when you switch it off at the bottom of the page.

Answers are kept in memory for a short time, so visitors who look at the same token share calls. The free plan has 200 calls per day and Pro has 10,000. Current limits: [madeonsol.com/pricing](https://madeonsol.com/pricing).

## How it works

```text
browser  ->  /api/token/<mint>/<panel>  ->  madeonsol.com/api/v1
             reads the key, checks input,
             caches, limits, normalizes
```

| Where                        | What                                                                    |
| ---------------------------- | ----------------------------------------------------------------------- |
| `lib/server/madeonsol.ts`    | The only file that reads the key. The key stays on the server.          |
| `lib/server/panels.ts`       | Which API path, cache time and fixture belong to each panel             |
| `lib/server/normalize.ts`    | Turns API answers into the types of `lib/view-types.ts`                 |
| `lib/server/brake.ts`        | Limits how fast visitors can spend your calls                           |
| `components/token-view.tsx`  | The whole page as a function of its data. It loads nothing itself.      |
| `components/token-page.tsx`  | Loading, refreshing, retrying                                           |
| `components/price-chart.tsx` | [Lightweight Charts](https://github.com/tradingview/lightweight-charts) |
| `fixtures/`                  | Sample answers in the exact shape of the API, with made-up addresses    |

To use another data source, replace `lib/server/`. The components only know `lib/view-types.ts`.

Two rules run through the code. A value that the API does not know is `null` and is shown as "unknown", never as 0. An answer in an unexpected shape is an error, never an empty list.

## Before you put it online

- **License.** Free, Pro and Ultra are for internal use. Showing the data to other people needs a Business or Enterprise plan, with a visible "Powered by MadeOnSol" link. Read the [terms](https://madeonsol.com/terms).
- **Your quota.** Anyone who can open the page can spend your calls. The built-in brake lives in the memory of one server and trusts `x-forwarded-for`. Add the rate limiting of your host, or a login.
- **Token images** load straight from the address the token's creator chose, so that host sees your visitors' IP addresses. Use an image proxy to avoid this.
- **Chart credit.** Lightweight Charts asks for a visible link to TradingView. The logo in the chart takes care of that. Keep `attributionLogo` on, or place the link elsewhere.

## Limits

- The lists show what the API has recorded, not every trade ever made. Trades by known traders start at 0.05 SOL.
- Trades and prices are requested, not streamed. The API also has WebSocket streams.
- The sample has one candle length (5 minutes). With a key you can choose from 1 minute to 1 day.
- Risk checks describe what is on chain now. They are not a prediction and not advice.

## Commands

```shell
npm run dev        # start
npm run test       # unit tests: formatting, unknown values, error answers, key isolation
npm run typecheck
npm run lint
npm run ci         # all checks and a production build
```

Code: MIT. The Archivo font in `app/fonts` is under the SIL Open Font License, see `app/fonts/OFL.txt`.
