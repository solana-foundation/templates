import {
  createClient,
  extendClient,
  type TransactionModifyingSigner,
} from "@solana/kit";
import {
  solanaRpcConnection,
  solanaRpc,
  rpcAirdrop,
} from "@solana/kit-plugin-rpc";

export type ClusterMoniker = "devnet" | "testnet" | "mainnet" | "localnet";

export const CLUSTERS: ClusterMoniker[] = [
  "devnet",
  "testnet",
  "mainnet",
  "localnet",
];

const CLUSTER_URLS: Record<ClusterMoniker, string> = {
  devnet: "https://api.devnet.solana.com",
  testnet: "https://api.testnet.solana.com",
  mainnet: "https://api.mainnet-beta.solana.com",
  localnet: "http://localhost:8899",
};

const WS_URLS: Record<ClusterMoniker, string> = {
  devnet: "wss://api.devnet.solana.com",
  testnet: "wss://api.testnet.solana.com",
  mainnet: "wss://api.mainnet-beta.solana.com",
  localnet: "ws://localhost:8900",
};

function connection(cluster: ClusterMoniker) {
  return {
    rpcUrl: CLUSTER_URLS[cluster],
    rpcSubscriptionsUrl: WS_URLS[cluster],
  };
}

export function createTransactionClient(
  cluster: ClusterMoniker,
  payer: TransactionModifyingSigner
) {
  return createClient()
    .use((client) => extendClient(client, { payer }))
    .use(
      solanaRpc({ ...connection(cluster), transactionConfig: { version: 1 } })
    );
}

export function createSolanaClient(cluster: ClusterMoniker) {
  return createClient()
    .use(solanaRpcConnection(connection(cluster)))
    .use(rpcAirdrop());
}

export type SolanaClient = ReturnType<typeof createSolanaClient>;
