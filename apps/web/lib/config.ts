export type ClusterName = "devnet" | "testnet" | "mainnet-beta" | "localnet" | "custom";

export interface ChainConfig {
  cluster: ClusterName;
  rpcUrl: string;
  programId: string;
}

const PUBLIC_ENDPOINTS: Record<Exclude<ClusterName, "custom">, string> = {
  devnet: "https://api.devnet.solana.com",
  testnet: "https://api.testnet.solana.com",
  "mainnet-beta": "https://api.mainnet-beta.solana.com",
  localnet: "http://127.0.0.1:8899",
};

const DEFAULT_PROGRAM_ID = "VaU1t11111111111111111111111111111111111111";

export function initialChainConfig(env: Record<string, string | undefined> = process.env): ChainConfig {
  const configured = env.NEXT_PUBLIC_SOLANA_CLUSTER;
  const cluster: ClusterName = configured === "testnet" || configured === "mainnet-beta" || configured === "localnet" || configured === "custom"
    ? configured
    : "devnet";
  return {
    cluster,
    rpcUrl: env.NEXT_PUBLIC_SOLANA_RPC_URL || PUBLIC_ENDPOINTS[cluster === "custom" ? "devnet" : cluster],
    programId: env.NEXT_PUBLIC_VAULT_PROGRAM_ID || DEFAULT_PROGRAM_ID,
  };
}

export function configForCluster(cluster: ClusterName, current: ChainConfig): ChainConfig {
  return {
    ...current,
    cluster,
    rpcUrl: cluster === "custom" ? current.rpcUrl : PUBLIC_ENDPOINTS[cluster],
  };
}

export function explorerUrl(value: string, config: ChainConfig, kind: "address" | "tx" = "address"): string {
  const path = kind === "tx" ? "tx" : "address";
  const cluster = config.cluster === "mainnet-beta" ? "" : config.cluster === "custom"
    ? `?cluster=custom&customUrl=${encodeURIComponent(config.rpcUrl)}`
    : `?cluster=${config.cluster}`;
  return `https://explorer.solana.com/${path}/${value}${cluster}`;
}
