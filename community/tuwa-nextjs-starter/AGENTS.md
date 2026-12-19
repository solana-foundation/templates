# AGENTS.md: tuwa-nextjs-starter

> Self-contained guide for AI coding agents working in this template. Everything needed to extend wallet connection, SIWX sign-in, Pulsar transaction tracking, and Codama Solana program calls is documented locally below.

This app is a Solana-only Next.js App Router starter built on the TUWA SDK (`@tuwaio/sdk` + `@tuwaio/solana-sdk`), `@solana/kit`, and Wallet Standard. It demonstrates:

- Wallet connection for every Wallet Standard wallet with reload reconnect (`Satellite Connect` + `Nova Connect`)
- CAIP-122 wallet sign-in verified on the server with an `HttpOnly` session cookie (`SIWX`)
- Tracked devnet counter program transactions (`processed` -> `confirmed` -> `finalized`) with persistent history and reload recovery (`Pulsar` + `Nova Transactions` + `Codama`)

The build intentionally contains no EVM code or EVM dependencies.

---

## 1. Stack and Runtime

| Layer      | Technology                                                                              |
| ---------- | --------------------------------------------------------------------------------------- |
| Runtime    | Node.js `^22.13.0 \|\| >=24` (`engines.node` in `package.json`)                         |
| Framework  | Next.js `16.4` (App Router, Turbopack), React `19.3`                                    |
| Language   | TypeScript `6` (strict mode, no `any`)                                                  |
| Styling    | Tailwind CSS `v4` + precompiled `@tuwaio/sdk/styles/all.css` (`--tuwa-*` CSS variables) |
| State      | `zustand` `5`, `immer` `11`                                                             |
| Solana     | `@solana/kit` `8.6`, `@solana/webcrypto-ed25519-polyfill`, Wallet Standard              |
| TUWA SDK   | `@tuwaio/sdk` `0.9` + `@tuwaio/solana-sdk` `0.7`                                        |
| IDL Client | Codama (`@codama/cli`, `@codama/nodes-from-anchor`, `@codama/renderers-js`)             |

---

## 2. Commands and Environment

| Command                | Purpose                                                                          |
| ---------------------- | -------------------------------------------------------------------------------- |
| `pnpm dev`             | Start Next.js dev server (`next dev --turbopack`)                                |
| `pnpm build`           | Production build (`next build --turbopack`); requires `SIWX_DEMO_SIGNING_SECRET` |
| `pnpm start`           | Serve the production build; requires `SIWX_DEMO_SIGNING_SECRET`                  |
| `pnpm lint`            | Check ESLint + Prettier rules                                                    |
| `pnpm lint:fix`        | Auto-fix ESLint and Prettier issues                                              |
| `pnpm generate:solana` | Regenerate `src/programs/solanatest/generated` from the Anchor IDL via Codama    |

Environment variables (see `.env.example`; never commit `.env` or real secrets):

| Variable                   | Visibility  | Purpose                                                                                             |
| -------------------------- | ----------- | --------------------------------------------------------------------------------------------------- |
| `SIWX_DEMO_SIGNING_SECRET` | Server only | Signs stateless SIWX session cookies (>= 32 chars, `openssl rand -base64 32`). Required in prod.    |
| `NEXT_PUBLIC_APP_URL`      | Public      | Origin accepted by the SIWX server policy. Default: `http://localhost:3000`.                        |
| `NEXT_PUBLIC_ALCHEMY_KEY`  | Public      | Optional Alchemy key for Solana Mainnet RPC. Default: public `https://api.mainnet-beta.solana.com`. |

Devnet calls use `https://api.devnet.solana.com` (`src/configs/appConfig.ts`).

---

## 3. Project Map

```text
codama.json                                        # Codama JS renderer config (kitImportStrategy: "rootOnly")
src/
├── app/
│   ├── api/siwx/[...siwx]/route.ts                # /api/siwx/{nonce,verify,session,logout} handler
│   ├── layout.tsx                                 # Root layout, metadata, Providers + Header
│   └── page.tsx                                   # Renders HomePage
├── components/
│   ├── Header.tsx                                 # Top bar with Nova ConnectButton
│   ├── HomePage.tsx                               # Wallet gate -> TransactionsBlockWrapper
│   ├── Panel.tsx                                  # Monochrome framed panel and footer
│   ├── classNames.ts                              # Shared Tailwind class helpers
│   └── solana/
│       ├── TransactionsBlockWrapper.tsx           # Counter list, useTxFinished refresh, actions
│       ├── TxActionButtonInitialize.tsx           # Create counter account (new KeyPairSigner)
│       ├── TxActionButtonIncrement.tsx            # Increment u8 counter (disabled at 255)
│       ├── TxActionButtonDecrement.tsx            # Decrement u8 counter (disabled at 0)
│       └── TxActionButtonClose.tsx                # Close counter account and reclaim rent
├── configs/appConfig.ts                           # appConfig.appUrl and solanaRPCUrls (by cluster name)
├── constants.ts                                   # Deployed devnet counter PROGRAM_ID
├── hooks/
│   ├── pulsarStoreHook.ts                         # Module-level Pulsar store + usePulsarStore
│   └── storeHook.ts                               # Zustand context hook for counter accounts
├── lib/authConfig.ts                              # Fail-closed DEMO_SIGNING_SECRET resolver
├── programs/
│   ├── index.ts                                   # Re-exports generated client + getSolanatestProgramAccounts
│   └── solanatest/generated/                      # Generated by `pnpm generate:solana` (DO NOT EDIT)
├── providers/
│   ├── index.tsx                                  # SatelliteConnectProviders -> StoreProvider
│   ├── SatelliteConnectProviders.tsx              # SatelliteConnectProvider, SolanaConnectorsWatcher, NovaConnectProvider + SIWX
│   ├── NovaTransactionsProvider.tsx               # NovaTransactionsProvider + useInitializeTransactionsPool
│   └── StoreProvider.tsx                          # Sequence-guarded devnet account fetcher store
├── styles/app.css                                 # @tuwaio/sdk/styles/all.css, Tailwind v4, --tuwa-* theme overrides
├── targets/solanatest/idl/solanatest.json         # Anchor IDL for the devnet counter program
└── transactions/
    ├── index.ts                                   # TxType enum, TransactionUnion, txActions registry
    └── solana/{initialize,increment,decrement,close}.ts # signAndSendSolanaTx wrappers
```

---

## 4. TUWA SDK Import Map (Solana-Only)

Dependencies point one way: `Orbit <- SIWX, Satellite Connect, Pulsar <- Nova UI Kit <- TUWA SDK`. Never import EVM subpaths (`@tuwaio/evm-sdk/*`, `@tuwaio/sdk/nova-connect/evm`).

| Subpath                                                         | Exports used in Solana apps                                                                                                                                                                                                                     |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@tuwaio/sdk/orbit`                                             | `OrbitAdapter`, `SOLANA_CHAIN_IDS`, `getSolanaChainId`, `getSolanaCluster`, `selectAdapterByKey`, `shortAddress`, CAIP helpers (`toCaip2ChainId`, `formatCaip10AccountId`, `parseCaip10AccountId`, `formatCaip19AssetId`, `parseCaip19AssetId`) |
| `@tuwaio/sdk/pulsar`                                            | `createPulsarStore`, `createBoundedUseStore`, `Transaction`, `TransactionStatus`, `useInitializeTransactionsPool`, `useTxFinished`, `initializePollingTracker`                                                                                  |
| `@tuwaio/sdk/satellite`, `@tuwaio/sdk/nova-connect/satellite`   | `SatelliteConnectProvider`, `useSatelliteConnectStore`, `Connection`                                                                                                                                                                            |
| `@tuwaio/sdk/nova-connect`                                      | `NovaConnectProvider`, `NovaConnectProviderProps`                                                                                                                                                                                               |
| `@tuwaio/sdk/nova-connect/components`, `/hooks`, `/i18n`        | `ConnectButton`, `ConnectButtonCustomization`, `useWalletConnectors`, locale label packs                                                                                                                                                        |
| `@tuwaio/sdk/nova-transactions`, `/nova-transactions/providers` | `TxActionButton`, `HashLink`, `defaultLabels`, `NovaTransactionsLabels`, `NovaTransactionsProvider`                                                                                                                                             |
| `@tuwaio/sdk/nova-core`, `/nova-core/utils`                     | `QuasarLoader`, `cn`                                                                                                                                                                                                                            |
| `@tuwaio/sdk/nova-icons/24/outline`, `/24/solid`                | UI icons                                                                                                                                                                                                                                        |
| `@tuwaio/sdk/siwx`, `/siwx/core`                                | Browser SIWX state (`useSiwxSessionStore`), `isSessionMatchingTarget`                                                                                                                                                                           |
| `@tuwaio/sdk/siwx/server`                                       | `getSiwxServerSession`, `isSessionMatchingTarget`, `MemorySiwxNonceStore`, `MemorySiwxSessionStore`, `generateSiwxJwtKey`, `importSiwxJwtKey`                                                                                                   |
| `@tuwaio/sdk/siwx/server-next`                                  | `createStatelessDemoSiwxHandler`, `createSiwxApiHandler`, `getSiwxServerSession`                                                                                                                                                                |
| `@tuwaio/sdk/styles/all.css`                                    | Precompiled Nova styles (or individually: `nova-core.css`, `nova-connect.css`, `nova-transactions.css`)                                                                                                                                         |
| `@tuwaio/solana-sdk/orbit`                                      | `createSolanaRPC`, `createSolanaClientWithCache`, `createSolanaTransactionSendingSigner`, `SolanaClient`                                                                                                                                        |
| `@tuwaio/solana-sdk/pulsar`                                     | `pulsarSolanaAdapter`, `signAndSendSolanaTx`, `solanaFetcher`                                                                                                                                                                                   |
| `@tuwaio/solana-sdk/satellite`                                  | `satelliteSolanaAdapter`, `SolanaConnection`                                                                                                                                                                                                    |
| `@tuwaio/solana-sdk/nova-connect`                               | `SolanaConnectorsWatcher`                                                                                                                                                                                                                       |

---

## 5. Core Patterns

### 5.1 Adding a Tracked Solana Transaction

1. Add a member to `TxType` and a typed variant to `TransactionUnion` in `src/transactions/index.ts`.
2. Add an action wrapper in `src/transactions/solana/<action>.ts` that builds a Codama instruction and passes it to `signAndSendSolanaTx` (`@tuwaio/solana-sdk/pulsar`), then register it on `txActions`.
3. Trigger it through `executeTxAction` of `usePulsarStore` and render a `TxActionButton`:

```tsx
'use client';

import type { Address } from '@solana/kit';
import { TxActionButton } from '@tuwaio/sdk/nova-transactions';
import { OrbitAdapter } from '@tuwaio/sdk/orbit';
import { createSolanaClientWithCache, createSolanaTransactionSendingSigner } from '@tuwaio/solana-sdk/orbit';
import type { SolanaConnection } from '@tuwaio/solana-sdk/satellite';

import { usePulsarStore } from '@/hooks/pulsarStoreHook';
import { txActions, TxType } from '@/transactions';

export function ExampleActionButton({
  activeWallet,
  contractAddress,
  currentCount,
}: {
  activeWallet: SolanaConnection;
  contractAddress: Address;
  currentCount: number;
}) {
  const executeTxAction = usePulsarStore((state) => state.executeTxAction);
  const transactionsPool = usePulsarStore((state) => state.transactionsPool);
  const getLastTxKey = usePulsarStore((state) => state.getLastTxKey);

  const handleAction = async () => {
    const { connectedAccount } = activeWallet;
    if (!connectedAccount) return;
    await executeTxAction({
      // Create the signer inside actionFunction (runs after Pulsar validates desiredChainID)
      actionFunction: () =>
        txActions.incrementSolana({
          client: createSolanaClientWithCache({ rpcUrlOrMoniker: 'devnet' }),
          signer: createSolanaTransactionSendingSigner(connectedAccount, 'devnet'),
          contractAddress,
        }),
      params: {
        type: TxType.increment,
        adapter: OrbitAdapter.SOLANA,
        desiredChainID: 'devnet',
        title: ['Incrementing', 'Incremented', 'Error', 'Replaced'],
        description: `New value will be ${currentCount + 1}`,
        payload: { contractAddress, value: currentCount + 1 },
        withTrackedModal: true,
      },
    });
  };

  return (
    <TxActionButton
      action={handleAction}
      transactionsPool={transactionsPool}
      getLastTxKey={getLastTxKey}
      walletAddress={activeWallet.address}
      disabled={!activeWallet.isConnected || currentCount === 255}
    >
      Increment
    </TxActionButton>
  );
}
```

### 5.2 Refreshing Data When a Transaction Finishes

Callbacks passed to `executeTxAction` (`onSuccess`, `onError`, `onReplaced`) are not serializable to `localStorage` and are lost if the user reloads while a transaction is pending. Refetch on-chain data via `useTxFinished` (`@tuwaio/sdk/pulsar`) — or `onTxFinished` in `createPulsarStore` outside React — which fires once for every transaction reaching `Success`, `Failed`, or `Replaced`, including restored ones:

```tsx
const subscribeTxFinished = usePulsarStore((state) => state.subscribeTxFinished);

useTxFinished({
  subscribeTxFinished,
  onFinished: async (tx) => {
    if (tx.adapter !== OrbitAdapter.SOLANA || tx.status !== TransactionStatus.Success) return;
    await getAccounts();
    if (tx.type === TxType.close) removeAccFromStore(tx.payload.contractAddress);
  },
});
```

Keep async list fetches guarded by a monotonic request sequence counter (as in `src/providers/StoreProvider.tsx`) so a slower older RPC response never overwrites a newer result or hides a fresh success behind an older error.

### 5.3 Reading the SIWX Session on the Server

Browser SIWX state (`@tuwaio/sdk/siwx`) is UI state only — never trust a wallet address or session object sent by the client. Always read and verify the `HttpOnly` cookie on the server:

```ts
'use server';

import { getSiwxServerSession, isSessionMatchingTarget } from '@tuwaio/sdk/siwx/server';
import { cookies } from 'next/headers';

import { DEMO_SIGNING_SECRET } from '@/lib/authConfig';

export async function saveProfile(walletAddress: string, nickname: string) {
  const session = await getSiwxServerSession({
    cookieSource: await cookies(),
    signingSecret: DEMO_SIGNING_SECRET,
  });
  if (!session || !isSessionMatchingTarget(session, walletAddress)) {
    throw new Error('Unauthorized');
  }

  return { walletAddress, nickname };
}
```

**Production upgrade path:** `src/app/api/siwx/[...siwx]/route.ts` uses `createStatelessDemoSiwxHandler` so the starter runs without a database (signed 30-minute cookie, non-revocable before expiry, in-memory single-instance nonce cache). For production deployments, replace it with `createSiwxApiHandler({ sessionStore, nonceStore, policy })` backed by a shared Redis or database store, and pass `sessionStore` instead of `signingSecret` to `getSiwxServerSession`. If an external service needs a JWT, configure the `jwt` option with `importSiwxJwtKey` (`SIWX_JWT_PRIVATE_KEY` server-only) to expose `/api/siwx/token` and `/api/siwx/jwks`.

### 5.4 Custom Wallet List

Wallet Standard extensions can register after the initial render. Read installed wallets reactively with `useWalletConnectors()` from `@tuwaio/sdk/nova-connect/hooks` (or subscribe via `watchConnectors` on the Satellite store if building without Nova Connect). Never call `getConnectors()` once and store the snapshot.

### 5.5 Standalone Solana Tracking (Without React)

For background jobs or server-side tracking without the Pulsar store, use `initializePollingTracker` (`@tuwaio/sdk/pulsar`) with `solanaFetcher` (`@tuwaio/solana-sdk/pulsar`):

```ts
import { OrbitAdapter, SOLANA_CHAIN_IDS } from '@tuwaio/sdk/orbit';
import { initializePollingTracker } from '@tuwaio/sdk/pulsar';
import { solanaFetcher } from '@tuwaio/solana-sdk/pulsar';

export function trackSolanaSignature(signature: string) {
  initializePollingTracker({
    tx: {
      adapter: OrbitAdapter.SOLANA,
      txKey: signature,
      chainId: SOLANA_CHAIN_IDS.devnet, // CAIP-2 genesis-hash chain ID
      rpcUrl: 'https://api.devnet.solana.com',
      localTimestamp: Math.floor(Date.now() / 1000),
      pending: true,
    },
    fetcher: solanaFetcher,
    onSuccess: (status) => console.log('Finalized in slot', status.slot),
    onFailure: (status) => console.error('Failed or not finalized in time', status?.err),
  });
}
```

### 5.6 Solana Program Codegen (Codama)

- Source IDL: `src/targets/solanatest/idl/solanatest.json` (for legacy Anchor IDL format, ensure `metadata.address` is set so Codama populates `SOLANATEST_PROGRAM_ADDRESS`).
- Config: `codama.json` renders into `src/programs/solanatest/generated` with `kitImportStrategy: "rootOnly"` and `deleteFolderBeforeRendering: true`.
- Run `pnpm generate:solana` after any IDL change. Never hand-edit `src/programs/solanatest/generated`.
- Account decoding helper: `getSolanatestProgramAccounts` in `src/programs/index.ts` filters by `SOLANATEST_DISCRIMINATOR` and decodes base64 RPC accounts via `decodeSolanatest` + `parseBase64RpcAccount`.

---

## 6. Theming, Customization, and Labels

- **Stylesheet order (`src/styles/app.css`):** import `@tuwaio/sdk/styles/all.css` before `@import 'tailwindcss';`, then override `--tuwa-*` CSS variables on `:root` (light) and `.dark` (dark).
- **Theme variables:** `--tuwa-text-{primary,secondary,tertiary,accent,on-accent}`, `--tuwa-bg-{primary,secondary,muted}`, `--tuwa-border-{primary,secondary,strong}`, `--tuwa-{success,error,pending,info}-{bg,text,icon}`, `--tuwa-button-gradient-{from,to,from-hover,to-hover}`, `--tuwa-standart-button-{bg,hover}`, `--tuwa-rounded-corners`, `--tuwa-ring-width`, `--tuwa-testnet-icons`.
- **Current starter look:** monochrome paper-and-ink accent overrides in `src/styles/app.css`. Replace those overrides to apply your brand colors.
- **Component customization:** pass `customization` (`classNames`, `components`, `childCustomizations`) to Nova components, or `customization.modals.{connectModal,connectedModal}` on `NovaConnectProvider`.
  - A custom `connectModal` `components.ModalContainer` must forward `ref`, pass `className` and `style`, and be a flex column; a custom `components.MainContent` must be a flex container so modal height measurements work.
  - Do not set `config.animation` on `connectModal` or `animation.layout` on `connectedModal` (deprecated no-ops).
- **Labels:** `labels` on `NovaConnectProvider` accepts any flat subset of `NovaConnectLabels`; `labels` on `NovaTransactionsProvider` accepts whole groups of `NovaTransactionsLabels`.

---

## 7. Rules for Agents

### Dependencies

- Use `@solana/kit` and Wallet Standard (`@wallet-standard/*`) for Solana.
- Do not add `@solana/react`: `createSolanaTransactionSendingSigner` from `@tuwaio/solana-sdk/orbit` signs and sends through the connected Wallet Standard account.
- Do not add EVM packages (`@tuwaio/evm-sdk`, `viem`, `@wagmi/core`, `wagmi`, `ethers`, `web3.js`), legacy `@solana/web3.js`, `gill`, `siwe`, `@tuwaio/satellite-siwe-next-auth`, RainbowKit, ConnectKit, or Reown AppKit.

### Wiring and Chain IDs

- Create the Satellite adapter (`satelliteSolanaAdapter`), the Pulsar store (`createPulsarStore`), and the `siwx` config once at module level — never inside React components or render bodies.
- Render `<SolanaConnectorsWatcher />` inside `<SatelliteConnectProvider>`.
- Render `<NovaTransactionsProvider />` once and call `useInitializeTransactionsPool` once so pending transactions resume after a page reload.
- Pass `siwx` only to `NovaConnectProvider`, never to watchers, and always include `getNonce` (the `/api/siwx` routes reject unissued nonces).
- Do not enable impersonated wallet connectors alongside SIWX (they cannot sign messages and will be disconnected).
- Key `solanaRPCUrls` by cluster name (`mainnet`, `devnet`, `testnet`), never by `solana:...` CAIP-2 IDs.
- Respect the two Solana chain ID forms:
  - Satellite connections and Wallet Standard calls use cluster monikers (`devnet`, `mainnet`, `testnet`).
  - SIWX messages / `allowedChainIds` and Pulsar `tx.chainId` use CAIP-2 genesis-hash IDs (`SOLANA_CHAIN_IDS`, `getSolanaChainId` from `@tuwaio/sdk/orbit`).
  - Compare Solana chains with `getSolanaCluster`, and construct/parse CAIP IDs with `@tuwaio/sdk/orbit` helpers — never with string splitting or manual concatenation.

### Security and Auth Boundaries

- Keep secrets server-only (`SIWX_DEMO_SIGNING_SECRET`, any future `SIWX_JWT_PRIVATE_KEY` or DB credentials). Only `NEXT_PUBLIC_*` variables may be read in client code.
- Never commit `.env` files, private keys, seed phrases, or real API tokens; document new variables with safe placeholders in `.env.example`.
- Keep `src/lib/authConfig.ts` fail-closed in production (throw if `SIWX_DEMO_SIGNING_SECRET` is missing or shorter than 32 characters).
- Every wallet sign-in and on-chain transaction must be initiated by an explicit user action and approved in the user's wallet.
- Server code must validate sessions via `getSiwxServerSession` + `isSessionMatchingTarget` from the `HttpOnly` cookie, never from request body fields.

### State and Transactions

- Send all blockchain writes through `executeTxAction` on `usePulsarStore` and read transaction status from the store with single-field Zustand selectors (`usePulsarStore((state) => state.field)`), never by selecting the whole store or duplicating status in local `useState`.
- Refetch mutated on-chain data in `useTxFinished` (or `onTxFinished`), not only in `executeTxAction`'s `onSuccess`.
- Keep Pulsar transaction metadata within hard limits (`PulsarTransactionValidationError` otherwise): `title` <= 100 chars, `description` <= 300 chars, serialized `payload` < 10 KB.
- Solana transactions remain `pending` until `finalized`; track intermediate progress via `confirmationStatus` (`processed` -> `confirmed` -> `finalized`).
- Enforce on-chain program bounds in UI controls (for example, the counter is `u8`: disable decrement at `0` and increment at `255`).

### Styling, Code Quality, and Generated Code

- Merge Tailwind classes with `cn` from `@tuwaio/sdk/nova-core/utils` and style Nova-aligned surfaces using `--tuwa-*` CSS variables.
- Keep strict TypeScript without `any`; write code and comments in English.
- Never edit `src/programs/solanatest/generated` directly — regenerate with `pnpm generate:solana`.
- Run `pnpm lint:fix` (or `pnpm lint`) and verify `pnpm build` after changes.
