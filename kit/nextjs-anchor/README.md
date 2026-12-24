# nextjs-anchor

Next.js starter with Tailwind CSS, `@solana/kit`, and an Anchor vault program example.

## Getting Started

Install [Anchor 1.2.2](https://www.anchor-lang.com/docs/installation) and
[`cargo-build-sbf` 4.3.0 or newer](https://solana.com/upgrades/sbpfv3-programs)
before running setup. With AVM:

```shell
avm install 1.2.2
avm use 1.2.2
cargo install cargo-build-sbf --version 4.3.0 --locked
export PATH="${CARGO_HOME:-$HOME/.cargo}/bin:$PATH"
command -v cargo-build-sbf
cargo-build-sbf --version
```

Check that the executable is in Cargo's `bin` directory and reports version 4.3.0
or newer, rather than the older compiler bundled with the Solana CLI.

```shell
npx -y create-solana-dapp@latest -t solana-foundation/templates/kit/nextjs-anchor
```

```shell
npm install
npm run setup   # Builds the Anchor program and generates the TypeScript client
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), connect your wallet, and interact with the vault.

## What's Included

- **Wallet connection** via wallet-standard with auto-discovery and dropdown UI
- **V1 transactions** for deposits and withdrawals with Solana Kit 8. The account must support the selected network and the wallet must support V1 signing. Otherwise, balances remain visible but both actions are disabled.
- **Cluster switching** — devnet, testnet, mainnet, and localnet from the header
- **Wallet balance** display with airdrop button (devnet/testnet/localnet)
- **SOL Vault program** — deposit and withdraw SOL from a personal PDA vault
- **Toast notifications** with explorer links for every transaction
- **Error handling** — human-readable messages for common Solana and program errors
- **Codama-generated client** — type-safe program interactions using `@solana/kit`
- **Tailwind CSS v4** with light/dark mode toggle

## Stack

| Layer          | Technology                       |
| -------------- | -------------------------------- |
| Frontend       | Next.js 16, React 19, TypeScript |
| Styling        | Tailwind CSS v4                  |
| Solana Client  | `@solana/kit`, wallet-standard   |
| Program Client | Codama-generated, `@solana/kit`  |
| Program        | Anchor (Rust)                    |

## Project Structure

```
├── app/
│   ├── components/
│   │   ├── cluster-context.tsx  # Cluster state (React context + localStorage)
│   │   ├── cluster-select.tsx   # Cluster switcher dropdown
│   │   ├── grid-background.tsx  # Solana-branded decorative grid
│   │   ├── providers.tsx        # Wallet + theme providers
│   │   ├── theme-toggle.tsx     # Light/dark mode toggle
│   │   ├── vault-card.tsx       # Vault deposit/withdraw UI
│   │   └── wallet-button.tsx    # Wallet connect/disconnect dropdown
│   ├── generated/vault/        # Codama-generated program client
│   ├── lib/
│   │   ├── wallet/             # Wallet-standard connection layer
│   │   │   ├── types.ts        # Wallet types
│   │   │   ├── standard.ts     # Wallet discovery + session creation
│   │   │   ├── signer.ts       # WalletSession → TransactionSigner
│   │   │   └── context.tsx     # WalletProvider + useWallet() hook
│   │   ├── hooks/
│   │   │   ├── use-balance.ts  # SWR-based balance fetching
│   │   │   └── use-send-transaction.ts  # Transaction send with loading state
│   │   ├── cluster.ts          # Cluster endpoints + RPC factory
│   │   ├── lamports.ts         # SOL/lamports conversion
│   │   ├── errors.ts           # Transaction error parsing
│   │   └── explorer.ts         # Explorer URL builder + address helpers
│   └── page.tsx                # Main page
├── anchor/                     # Anchor workspace
│   └── programs/vault/         # Vault program (Rust)
└── codama.json                 # Codama client generation config
```

## Local Development

To test against a local validator instead of devnet:

1. **Start a local validator**

   ```bash
   solana-test-validator
   ```

2. **Deploy the program locally**

   ```bash
   solana config set --url localhost
   cd anchor
   anchor build --arch v3 --provider.cluster localnet
   anchor keys sync --provider.cluster localnet
   anchor build --arch v3 --provider.cluster localnet
   anchor deploy --provider.cluster localnet
   cd ..
   npm run codama:js   # Regenerate client with local program ID
   ```

3. **Switch to localnet** in the app using the cluster selector in the header.

## Deploy Your Own Vault

The included vault program is already deployed to devnet. To deploy your own:

> **Note:** `npm run setup` and `npm run anchor-build` pass `--ignore-keys` to build with the included devnet program ID (`F4jZpgbtTb6RWNWq6v35fUeiAsRJMrDczVPv9U23yXjB`) without a matching deployment keypair. The `localnet` entry in `Anchor.toml` also prevents Anchor's automatic ID synchronization on a fresh checkout; `--ignore-keys` alone does not prevent it. For your own devnet deployment, sync both localnet and devnet to your keypair before rebuilding. `anchor keys sync` may save its cluster override when IDs change, but leave the provider unchanged when IDs already match. Check the provider cluster after syncing.

### Prerequisites

- [Rust](https://rustup.rs/)
- [Solana CLI](https://solana.com/docs/intro/installation)
- [Anchor 1.2.2](https://www.anchor-lang.com/docs/installation) and `cargo-build-sbf` 4.3.0 or newer

### Steps

1. **Configure Solana CLI for devnet**

   ```bash
   solana config set --url devnet
   ```

2. **Create a wallet (if needed) and fund it**

   ```bash
   solana-keygen new
   solana airdrop 2
   ```

3. **Build and deploy the program**

   ```bash
   cd anchor
   anchor build --ignore-keys --arch v3 --provider.cluster devnet
   anchor keys sync --provider.cluster localnet
   anchor keys sync --provider.cluster devnet
   ```

   After syncing, make sure `cluster = "devnet"` is set in the existing `[provider]` section of `anchor/Anchor.toml`. Then continue from the `anchor` directory:

   ```bash
   anchor build --arch v3 --provider.cluster devnet
   anchor deploy --provider.cluster devnet
   cd ..
   ```

4. **Regenerate the client and restart**
   ```bash
   npm run setup   # Rebuilds program and regenerates client
   npm run dev
   ```

## Testing

The complete CI flow requires Node.js 22.18+ and the tools listed above.

```bash
npm run ci   # Program build, Rust tests, client generation, frontend checks, and amount-validation tests
```

Frontend amount-validation tests (Node.js 22.18+):

```bash
npm test
```

Program tests use [LiteSVM](https://github.com/LiteSVM/litesvm), a fast lightweight Solana VM for testing.

```bash
npm run anchor-test    # Build the program and run the Rust tests
```

The tests are in `anchor/programs/vault/src/tests.rs` and automatically use the program ID from `declare_id!`.

The build targets SBPFv3. Tests check the compiled ELF version as well as deposits
and withdrawals. To check the binary manually on Linux:

```shell
readelf -h anchor/target/deploy/vault.so | grep Flags:
# Flags: 0x3
```

## Regenerating the Client

If you modify the program, regenerate the TypeScript client:

```bash
npm run setup   # Or: npm run anchor-build && npm run codama:js
```

This uses [Codama](https://github.com/codama-idl/codama) to generate a type-safe client from the Anchor IDL.

## Learn More

- [Solana Docs](https://solana.com/docs) — core concepts and guides
- [Anchor Docs](https://www.anchor-lang.com/docs/introduction) — program development framework
- [Deploying Programs](https://solana.com/docs/programs/deploying) — deployment guide
- [@solana/kit](https://github.com/anza-xyz/kit) — Solana JavaScript SDK
- [Codama](https://github.com/codama-idl/codama) — client generation from IDL
