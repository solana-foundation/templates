## Solana Merkle Airdrop Distributor (Codama + Anchor)

A modern, script-driven Solana airdrop template that distributes SOL to many recipients efficiently using a Merkle tree. Only the 32‑byte Merkle root is stored on-chain. The project uses Anchor for the on-chain program, Codama for a generated TypeScript client, and the @solana/kit for transactions. This README focuses on how the program works and how to use it through the provided scripts.

### Table of Contents

- [Solana Merkle Airdrop Distributor (Codama + Anchor)](#solana-merkle-airdrop-distributor-codama--anchor)
  - [Table of Contents](#table-of-contents)
- [Prerequisites](#prerequisites)
  - [Quick Installation (Recommended)](#quick-installation-recommended)
  - [Manual Installation](#manual-installation)
    - [1. Install Rust](#1-install-rust)
    - [2. Install Solana CLI](#2-install-solana-cli)
    - [3. Install Anchor CLI](#3-install-anchor-cli)
    - [4. Install Node.js and Yarn](#4-install-nodejs-and-yarn)
  - [Verify Installation](#verify-installation)
  - [Solana CLI Basics](#solana-cli-basics)
    - [Configure Solana CLI](#configure-solana-cli)
    - [Create a Wallet](#create-a-wallet)
    - [Fund Your Wallet](#fund-your-wallet)
  - [Quick Setup](#quick-setup)
    - [Initialize the on-chain airdrop state and makes it ready for claiming:](#initialize-the-on-chain-airdrop-state-and-makes-it-ready-for-claiming)
  - [Architecture Overview](#architecture-overview)
  - [Merkle Airdrop Model](#merkle-airdrop-model)
    - [Why Merkle (root-only on-chain)](#why-merkle-root-only-on-chain)
    - [Proof format and verification flow](#proof-format-and-verification-flow)
  - [On-Chain Design](#on-chain-design)
    - [Accounts](#accounts)
    - [Instructions](#instructions)
    - [State transitions and funds flow](#state-transitions-and-funds-flow)
  - [Program Interactions](#program-interactions)
  - [Security and Safety](#security-and-safety)
  - [Testing and Validation](#testing-and-validation)
  - [Version and Compatibility Notes](#version-and-compatibility-notes)
  - [Using the Scripts](#using-the-scripts)
  - [FAQ](#faq)
  - [Glossary](#glossary)
  - [Gaps and Suggestions](#gaps-and-suggestions)
- [🎓 Key Technologies](#-key-technologies)

---

## Prerequisites

Before you can build and deploy Solana programs with this template, you need to install Rust, Solana CLI, and Anchor CLI on your system.

### Quick Installation (Recommended)

On Mac and Linux, run this single command to install all dependencies:

```bash
curl --proto '=https' --tlsv1.2 -sSfL https://solana-install.solana.workers.dev | bash
```

**Windows Users:** You must first install WSL (Windows Subsystem for Linux). Then run the command above in the Ubuntu (Linux) terminal.

Installer output varies. Complete [Install Anchor CLI](#3-install-anchor-cli) below
to select this template's pinned Anchor and standalone SBPF compiler, even if the
quick installation succeeds. Then continue with [Verify Installation](#verify-installation).

### Manual Installation

#### 1. Install Rust

Solana programs are written in Rust. Install it using rustup:

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
```

Reload your PATH environment variable:

```bash
. "$HOME/.cargo/env"
```

#### 2. Install Solana CLI

Install the Solana CLI tool suite:

```bash
sh -c "$(curl -sSfL https://release.anza.xyz/stable/install)"
```

Add Solana to your PATH (if prompted):

```bash
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
```

#### 3. Install Anchor CLI

Install Anchor Version Manager (AVM) for managing Anchor versions:

```bash
cargo install --git https://github.com/solana-foundation/anchor avm --force
```

Install the template's Anchor CLI and SBPFv3 build tools:

```bash
avm install 1.2.2
avm use 1.2.2
cargo install cargo-build-sbf --version 4.3.0 --locked
export PATH="${CARGO_HOME:-$HOME/.cargo}/bin:$PATH"
command -v cargo-build-sbf
cargo-build-sbf --version
```

The compiler must resolve to Cargo's `bin` directory and report 4.3.0 or newer,
not the older compiler bundled with the Solana CLI.

#### 4. Install Node.js and Yarn

Node.js and Yarn are required for running TypeScript tests and the frontend:

**Node.js:**

- Visit [nodejs.org](https://nodejs.org/) and install the LTS version
- Or use a version manager like `nvm`: `nvm install --lts && nvm use --lts`

**Yarn:**

```bash
npm install -g yarn
```

### Verify Installation

Check that all tools are installed correctly:

```bash
# Check Rust
rustc --version
# Use a current stable Rust toolchain

# Check Solana CLI
solana --version
# Install the stable CLI as described above

# Check Anchor CLI
anchor --version
# Expected: anchor-cli 1.2.2

cargo-build-sbf --version
# Expected: cargo-build-sbf 4.3.0 or newer

# Check Node.js
node --version
# Expected: v22.0.0+

# Check Yarn
yarn --version
# Expected: 1.22.1+
```

If you use npm, check its version before installing the template dependencies:

```bash
npm --version
# Use npm 11
```

Some Node.js 22 releases bundle npm 10, whose peer dependency resolver has a
[known failure](https://github.com/npm/cli/issues/9787) that reports
`Cannot read properties of null (reading 'edgesOut')`. On Node.js 22.9 or newer,
update npm before running `npm install`:

```bash
npm install --global npm@11
npm --version
# Expected: 11.x
```

### Solana CLI Basics

#### Configure Solana CLI

Set your cluster to devnet for development:

```bash
solana config set --url devnet
```

Check your current configuration:

```bash
solana config get
```

#### Create a Wallet

Generate a new keypair for development:

```bash
solana-keygen new
```

Get your wallet address:

```bash
solana address
```

#### Fund Your Wallet

Request devnet SOL for testing:

```bash
solana airdrop 2
```

Check your balance:

```bash
solana balance
```

**Note:** The airdrop command is limited to 5 SOL per request and may have rate limits. Alternatively, use the [Solana Web Faucet](https://faucet.solana.com/).

---

### Quick Setup

```bash
pnpm create solana-dapp@latest -t gh:solana-foundation/templates/community/merkle-airdrop
```

```bash
cd <your-project>
pnpm install
```

Generates the necessary TypeScript types and client code from the Solana program:

```bash
pnpm codama:generate
```

Then set up the program:

```bash
pnpm airdrop:setup
```

This single command will:

- ✅ Create deployment wallet and fund it with SOL
- ✅ Generate test wallets for airdrop recipients
- ✅ Build and deploy the Solana program
- ✅ Update all configuration files
- ✅ Generate the Merkle tree for airdrop distribution

When asked whether to generate a new program ID, answer `y` to create a new
program address, or `n` to keep the current program address. Reusing an address
does not reset its existing airdrop state or claim accounts.

New program keys and backups of the previous deployment key are kept in
`anchor/program-keypairs/<program-address>-keypair.json`. The active deployment
key is also stored in `anchor/target/deploy/solana_distributor-keypair.json`.
Keep these private files backed up outside the repository; they are ignored by
Git. Generating another ID does not delete the previous keys.

#### Initialize the on-chain airdrop state and makes it ready for claiming:

```bash
pnpm airdrop:init
```

```bash
pnpm dev
```

---

### Architecture Overview

Airdrop distribution is reduced to a single on-chain commitment (the Merkle root), with off-chain generated proofs enabling recipients to claim their exact allocation. The template provides scripts to deploy, initialize, and claim using a type-safe, generated client.

```ascii
┌──────────────────────────────────────────────────────────┐
│                   Off-chain Preparation                  │
│  recipients.json  →  Merkle Tree  →  Root + Proofs       │
└───────────────┬───────────────────────┬──────────────────┘
                │                       │
  initialize(root, totalAmount)     claim(proof, amount, index)
                │                       │
        ┌───────▼─────────┐       ┌─────▼────────────────┐
        │  Airdrop State  │       │  Claim Status (PDA)  │
        │  (root stored)  │       │  per recipient       │
        └───────┬─────────┘       └──────────┬───────────┘
                │                            │
                │ funds                      │ prevent double-claim
                │                            │
           ┌────▼──────────┐            ┌────▼──────────┐
           │ Vault (PDA)   │ ───SOL──▶  │ Recipient     │
           └───────────────┘            └───────────────┘
```

---

### Merkle Airdrop Model

#### Why Merkle (root-only on-chain)

- Storing each recipient on-chain is expensive. A Merkle tree commits to the entire set with a single 32‑byte root.
- Each recipient proves inclusion with a logarithmic-size proof. On-chain verifies the proof against the stored root.
- Benefits: smaller state, predictable compute cost, scalable to large recipient sets.

#### Proof format and verification flow

- Leaf: hash of recipient data, typically `H(pubkey || amount)`. The exact encoding must match what the generator uses.
- Proof: ordered array of sibling hashes along the path to the root.
- Verification (simplified):
  1. Compute `leaf = H(pubkey || amount)` matching the off-chain generator’s format.
  2. Fold siblings: for each proof node, `hash = H(order(left, right))` using the known left/right order (often guided by `leafIndex`).
  3. Compare computed hash to the stored Merkle root; if equal, the claim is valid.

Gotcha: Proof order and the leaf encoding must match exactly. Any mismatch yields “invalid proof.”

---

### On-Chain Design

#### Accounts

- Airdrop State PDA
  - Purpose: Stores the Merkle root and global airdrop parameters, and holds the distributed SOL.
  - Seeds: ["merkle_tree"]
  - Data (typical):
    - `authority: Pubkey` — entity initializing the airdrop
    - `merkleRoot: [u8; 32]`
    - `totalAmount: u64` — total lamports allocated
    - `claimedAmount: u64` — cumulative claimed lamports
    - `bump: u8`
  - Space: `8 (discriminator) + 32 + 32 + 8 + 8 + 1` ≈ 89 bytes; allocate with headroom (e.g., 128 bytes)

The program-owned airdrop state is also the vault; there is no separate vault PDA.

- Claim Status PDA (per recipient)
  - Purpose: Prevents double-claim.
  - Example seeds: ["claim", airdropState, recipientPubkey]
  - Data: the eight-byte Anchor discriminator. Its existence marks the wallet as claimed.
  - Space: 8 bytes. The claimant pays its rent and the transaction fee.

Gotcha: Seeds shown are representative. Use the seeds compiled into your program and generated client.

#### Instructions

- initializeAirdrop
  - Inputs: `merkleRoot: [u8; 32]`, `totalAmount: u64`
  - Accounts: `authority (signer)`, `airdropState (PDA)`, `systemProgram`
  - Effects:
    - Creates/initializes `airdropState`
    - Records the Merkle root and total allocation
    - Transfers the total allocation from the authority to the airdrop state

- claimAirdrop
  - Inputs: `amount: u64`, `leafIndex: u32|u64`, `proof: [[u8; 32]]`
  - Accounts: `signer (recipient)`, `airdropState`, `claimStatus (PDA)`, `systemProgram`
  - Effects:
    - Verifies the Merkle proof matches `(recipient, amount, index)`
    - Ensures `claimStatus` indicates not yet claimed
    - Marks as claimed and transfers `amount` lamports from `vault` to `signer`
    - Updates `claimedAmount`

Safeguards:

- Double-claim protection via `Claim Status` PDA.
- Only the authority can update the root. Existing claim accounts remain claimed after an update.
- Program-owned vault: only program logic moves funds.

#### State transitions and funds flow

- Initialize: `airdropState` is created with root and totals; `vault` is established and funded for the airdrop.
- Claim: Upon proof verification, lamports flow from `vault` to the claimant; `claimStatus` is created and marked to prevent reuse.
- Completion: When `claimedAmount == totalAmount`, distribution is complete. Any remainder handling (e.g., sweep/close) depends on program design.

---

### Program Interactions

Below are concise TypeScript examples using the generated Codama client. These snippets assume the scripts have already generated and wired the client paths. Use @solana/kit to create and send transactions.

Initialize airdrop:

```ts
import { getInitializeAirdropInstruction } from './anchor/generated/clients/ts/instructions/initializeAirdrop'
import { address } from '@solana/kit' // Solana Kit address helpers
// import your client, RPC, and wallet abstractions from your app’s runtime

const initIx = getInitializeAirdropInstruction({
  airdropState: airdropStatePda, // PDA derived by client/helpers
  authority: authoritySigner, // TransactionSigner
  merkleRoot: new Uint8Array(root32), // 32-byte root
  amount: BigInt(totalLamports), // u64
})

// Use your Solana Kit transaction helpers to send:
// await sendInstructions([initIx], { payer: authority, rpc });
```

Claim airdrop:

```ts
import { getClaimAirdropInstruction } from './anchor/generated/clients/ts/instructions/claimAirdrop'
import { address } from '@solana/kit'

const proofBytes = proofHexArray.map((h) => new Uint8Array(Buffer.from(h.slice(2), 'hex')))

const claimIx = getClaimAirdropInstruction({
  airdropState: airdropStatePda,
  userClaim: claimStatusPda, // PDA for this recipient
  signer: recipientSigner, // claimant TransactionSigner
  proof: proofBytes, // [[u8; 32]]
  amount: BigInt(recipientLamports),
  leafIndex: recipientIndex,
})

// await sendInstructions([claimIx], { payer: recipient, rpc });
```

Gotcha: Ensure the proof, amount, and index fed to the instruction are exactly those used by the Merkle generator that produced the root.

---

### Security and Safety

- Common pitfalls
  - Proof mismatch: Using a different hashing or encoding than the generator yields “invalid proof.”
  - Program ID mismatch: If the deployed ID differs from what the client expects, instruction builders point to the wrong program.
  - Replay/double-claim: Prevented by `Claim Status` PDA; if missing or mismatched seeds, a second claim may slip through in theory—stick to the generated client and canonical seeds.

- Upgrade authority and immutability
  - Keep the upgrade authority secure. Consider making the program immutable after thorough testing.
  - If upgradable, document any migration strategy for vault and state.

- Limits
  - Compute budget: Proof depth increases compute cost (~O(log n)). Very deep trees need budget tuning.
  - Account sizes: Reserve adequate space for PDAs (Anchor discriminator adds 8 bytes).
  - Transaction size: Large proofs or multiple instructions may approach limits; use single-claim per transaction.

Changing recipients requires an authority-approved root update and synchronized recipient data. Updating the root does not reset existing claim accounts.

---

### Browser Wallet Claims

The frontend uses Kit 8 RPC/wallet plugins and `@solana/react`. Connect an eligible
Wallet Standard wallet that advertises V1 transaction support, then approve the
claim in that wallet. The app does not load a claimant private key.

Set `NEXT_PUBLIC_PROGRAM_ID` to your deployed distributor and
`NEXT_PUBLIC_SOLANA_NETWORK` to `devnet`, `testnet`, or `mainnet` (default: devnet).
Optional `NEXT_PUBLIC_RPC_URL` and `NEXT_PUBLIC_RPC_WS_URL` configure a matching
RPC pair. Keep the wallet on that same network. Regenerate recipients after setup
so the browser's Merkle root matches the initialized on-chain state.

Never put secret keys into Next.js configuration or public environment variables.
If an older build included `USER_PRIVATE_KEY` through `next.config.ts`, treat that
key as exposed and replace it. Administrative signer files belong only in the
local setup scripts and must not be committed or served to browsers.

Claims use V1, estimate resource limits and fees, and check the payer's ability to
fund the new claim account's rent. RPC failures are not treated as unclaimed
accounts. Switching accounts or disconnecting cancels pending preparation.

### Testing and Validation

To compile SBPFv3, generate the client and run isolated program tests without a
wallet, RPC server or deployment:

```bash
npm run anchor-test
npm run codama:js
readelf -h anchor/target/deploy/solana_distributor.so | grep Flags:
# Flags: 0x3
```

The local LiteSVM tests cover initialization, valid claims, duplicate claims,
invalid proofs, amount/index changes and root-update authority. They also reject
a binary built for an older SBPF version. The `localnet` entry in `Anchor.toml`
keeps a fresh build from automatically replacing the included program ID.

`npm run ci` compiles the program once, runs the Rust tests, generates the client,
and runs the production build, lint, formatting, and offline regression tests.
`npm run type-check:node` checks setup scripts after client generation. The network-based
`npm run test:program` requires the generated client, a deployed
program, and a funded local administrative signer; it is not part of frontend CI.
The script-level `verifyGillProof` helper requires the original leaf index as its
fourth argument; proofs are ordered, not sorted by hash value.

The optional `tests/local-runtime.test.ts` requires `SOLANA_TEST_RPC_URL` and
`SOLANA_TEST_WS_URL` for an already running local runtime with the distributor
program loaded. It rejects non-local RPC hosts, uses ephemeral signers, and checks
confirmed V1 initialization and claims for three recipients, exact balances, and
double-claim protection. Ordinary offline CI skips that one test explicitly.

The test suite validates:

- Initialization creates PDAs and records the Merkle root
- Happy-path claim transfers lamports and marks the claim
- Double-claim is rejected via `Claim Status` PDA
- Incorrect proof or wrong amount fails verification
- Aggregate `claimedAmount` reflects actual transfers

See `anchor/tests/solana-distributor-comprehensive.test.ts` for end‑to‑end coverage using the generated client and Solana Kit helpers.

---

### Version and Compatibility Notes

- Anchor CLI: 1.2.2
- cargo-build-sbf: 4.3.0 or newer, targeting SBPFv3
- Solana CLI: stable; select the standalone SBPF compiler as described above
- Rust: current stable; the SBPF compiler installs its own target toolchain
- Node.js: 22+

The template and generated client target these versions for consistent behavior and type compatibility.

---

### Using the Scripts

- Run the provided scripts in order to generate the client, deploy, and initialize the airdrop; then use the app or scripts to claim.
- Environment, program IDs, recipients, and Merkle artifacts are auto-managed by the scripts and committed to the expected paths.

---

### FAQ

- Why does my claim say “Address not eligible for this airdrop”?
  - The wallet is not in the recipients set used to produce the current Merkle root, or the proof/amount/index don’t match.

- I see “Program ID mismatch.” What now?
  - Ensure your generated client and scripts reference the deployed program ID. Re-run the script that fixes IDs and regenerates the client.

- Claims fail with “invalid proof.”
  - Ensure the generator and on-chain hashing agree on leaf encoding and sibling order. Regenerate proofs after any recipients change.

- Can someone claim twice with the same wallet?
  - No. The claim creates a `Claim Status` PDA keyed by `(airdropState, recipient)`. Second attempts are rejected.

- What if the vault runs out of SOL?
  - Claims will fail. Replenishment behavior depends on your program’s design. This template expects sufficient initial funding during initialization.

- Can I rotate the authority?
  - Not by default. Authority primarily matters at initialization. Changing authorities typically requires explicit program support and migration.

---

### Glossary

- Merkle root: A 32‑byte commitment to a set. Verifies inclusion with minimal proofs.
- Merkle proof: A sequence of sibling hashes used to reconstruct the root from a leaf.
- PDA (Program Derived Address): Deterministic, program-owned address derived from seeds, not signable by a private key.
- Lamports: Smallest unit of SOL (1 SOL = 1,000,000,000 lamports).
- Discriminator: Anchor’s 8‑byte account type prefix stored in every account it manages.
- Authority: The signer that initializes the airdrop; typically controls setup, not claims.
- Vault: Program-owned System Account holding the lamports to distribute.

---

### Gaps and Suggestions

- Explicit seeds and data layouts: Document the exact PDA seeds and account layouts as compiled, including endianness and serialization formats, in `anchor/README.md` alongside the IDL.
- Hashing details: Add a dedicated note specifying the leaf encoding and hash function, including byte order and any domain separators, to eliminate proof mismatches.
- Vault lifecycle: Clarify whether the vault can be topped up, swept, or closed, and under what authority or conditions.
- Compute guidance: Provide recommended compute budget and proof depth limits for large distributions, plus tips for splitting claims if needed.
- Error catalog: Include a short table mapping common on-chain error codes to actionable fixes to speed up debugging.
- Post-initialize governance: If upgrades remain enabled, document upgrade procedures and how they affect the client and deployed state; if not, state immutability explicitly.

---

## Key Technologies

- **[@solana/kit](https://github.com/anza-xyz/kit)**: Modern Solana JavaScript SDK
- **[@solana/react](https://www.npmjs.com/package/@solana/react)**: React integration for the Kit client
- **[Codama](https://github.com/codama-idl/codama)**: Automatic client generation
- **[Anchor Framework](https://www.anchor-lang.com/)**: Solana program development
- **[Vitest](https://vitest.dev/)**: Fast unit testing framework

---
