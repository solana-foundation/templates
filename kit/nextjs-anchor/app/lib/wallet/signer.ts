import {
  getCompiledTransactionMessageDecoder,
  getTransactionEncoder,
  getTransactionDecoder,
  type TransactionModifyingSigner,
} from "@solana/kit";
import type { WalletSession } from "./types";

/**
 * Uses TransactionModifyingSigner so the full signed transaction returned
 * by the wallet is preserved. This is critical because wallet-standard
 * signTransaction may return a modified transaction (e.g. added memo,
 * changed compute budget). Extracting only signatures and applying them
 * to the original message would cause a signature/message mismatch.
 */
function createModifyingSigner(
  session: WalletSession,
  chain: string
): TransactionModifyingSigner {
  return {
    address: session.account.address,
    modifyAndSignTransactions: (async (transactions: readonly unknown[]) => {
      const encoder = getTransactionEncoder();
      const decoder = getTransactionDecoder();
      const messageDecoder = getCompiledTransactionMessageDecoder();
      return Promise.all(
        transactions.map(async (tx) => {
          const wireBytes = new Uint8Array(
            encoder.encode(tx as Parameters<(typeof encoder)["encode"]>[0])
          );
          const signedBytes = await session.signTransaction!(wireBytes, chain);
          const signedTx = decoder.decode(signedBytes);
          if (messageDecoder.decode(signedTx.messageBytes).version !== 1) {
            throw new Error("Expected a V1 transaction from the wallet.");
          }
          // Return the full decoded transaction — preserving whatever the
          // wallet signed (including any message modifications).
          // Carry over the lifetimeConstraint from the original transaction
          // since it's runtime metadata not present in the wire format.
          return Object.freeze({
            ...signedTx,
            ...("lifetimeConstraint" in (tx as Record<string, unknown>)
              ? {
                  lifetimeConstraint: (tx as Record<string, unknown>)
                    .lifetimeConstraint,
                }
              : {}),
          });
        })
      );
    }) as unknown as TransactionModifyingSigner["modifyAndSignTransactions"],
  };
}

export function createWalletSigner(
  session: WalletSession,
  chain: string
): TransactionModifyingSigner | undefined {
  if (session.signTransaction && session.account.chains.includes(chain)) {
    return createModifyingSigner(session, chain);
  }
  return undefined;
}
