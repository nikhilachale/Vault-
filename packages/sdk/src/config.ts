import {
  clusterApiUrl,
  Connection,
  type Commitment,
  type ConnectionConfig,
} from "@solana/web3.js";

export type VaultCluster = "localnet" | "devnet" | "custom";

export interface VaultRpcConfig {
  cluster: VaultCluster;
  endpoint: string;
  commitment: Commitment;
}

export type VaultRpcInput =
  | VaultCluster
  | string
  | {
      cluster?: VaultCluster;
      endpoint?: string;
      commitment?: Commitment;
    };

export function resolveRpcConfig(input: VaultRpcInput = "localnet"): VaultRpcConfig {
  if (typeof input === "string") {
    if (input === "localnet") {
      return { cluster: "localnet", endpoint: "http://127.0.0.1:8899", commitment: "confirmed" };
    }
    if (input === "devnet") {
      return { cluster: "devnet", endpoint: clusterApiUrl("devnet"), commitment: "confirmed" };
    }
    if (input === "custom") {
      throw new Error("A custom RPC endpoint is required");
    }
    return { cluster: "custom", endpoint: assertEndpoint(input), commitment: "confirmed" };
  }

  const cluster = input.cluster ?? (input.endpoint ? "custom" : "localnet");
  const endpoint = input.endpoint ?? defaultEndpoint(cluster);
  return { cluster, endpoint: assertEndpoint(endpoint), commitment: input.commitment ?? "confirmed" };
}

export function createVaultConnection(input: VaultRpcInput = "localnet"): Connection {
  const config = resolveRpcConfig(input);
  const connectionConfig: ConnectionConfig = { commitment: config.commitment };
  return new Connection(config.endpoint, connectionConfig);
}

function defaultEndpoint(cluster: VaultCluster): string {
  if (cluster === "localnet") return "http://127.0.0.1:8899";
  if (cluster === "devnet") return clusterApiUrl("devnet");
  throw new Error("A custom RPC endpoint is required");
}

function assertEndpoint(value: string): string {
  const endpoint = value.trim();
  if (!endpoint) throw new Error("RPC endpoint cannot be empty");
  const url = new URL(endpoint);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("RPC endpoint must use http or https");
  }
  return endpoint;
}
