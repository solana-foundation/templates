"use client";

import { useState, useCallback, useMemo, useRef } from "react";
import { useSWRConfig } from "swr";
import type { Instruction } from "@solana/kit";
import { useWallet } from "../wallet/context";
import { useCluster } from "../../components/cluster-context";
import { createTransactionClient } from "../solana-client";

export function useSendTransaction() {
  const { signer } = useWallet();
  const { cluster } = useCluster();
  const { mutate } = useSWRConfig();
  const [isSending, setIsSending] = useState(false);
  const pending = useRef(false);

  const txClient = useMemo(
    () => (signer ? createTransactionClient(cluster, signer) : null),
    [cluster, signer]
  );

  const send = useCallback(
    async ({ instructions }: { instructions: readonly Instruction[] }) => {
      if (!txClient)
        throw new Error("Connect a wallet with V1 signing support.");
      if (pending.current) throw new Error("Transaction already pending.");
      pending.current = true;

      setIsSending(true);
      try {
        const result = await txClient.sendTransaction([...instructions]);
        void mutate(
          (key: unknown) =>
            Array.isArray(key) && key[0] === "balance" && key[1] === cluster
        );
        return result.context.signature;
      } finally {
        pending.current = false;
        setIsSending(false);
      }
    },
    [txClient, mutate, cluster]
  );

  return { send, isSending };
}
