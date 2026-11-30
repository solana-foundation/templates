# Anchor Vault Program

This template includes a simple SOL vault program built with [Anchor](https://www.anchor-lang.com/).

## Pre-deployed Program

The vault program is deployed on **devnet** at:

```
F4jZpgbtTb6RWNWq6v35fUeiAsRJMrDczVPv9U23yXjB
```

You can interact with it immediately by connecting your wallet to devnet.

## Deploying Your Own Program

Follow [Deploy Your Own Vault](../README.md#deploy-your-own-vault) for the Anchor
1.2.2 and SBPFv3 toolchain, program ID synchronization, provider selection and
TypeScript client regeneration.

## Program Overview

The vault program allows users to:

- **Deposit**: Send SOL to a personal vault PDA (Program Derived Address)
- **Withdraw**: Retrieve all SOL from your vault

Each user gets their own vault derived from their wallet address.

## Testing

From the template root, build the SBPFv3 program and run the LiteSVM tests:

```bash
npm run anchor-test
```
