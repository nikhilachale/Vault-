"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { configForCluster, initialChainConfig, type ChainConfig, type ClusterName } from "@/lib/config";
import type { WalletSigner } from "@/lib/sdk-adapter";

interface InjectedWallet extends WalletSigner {
  isPhantom?: boolean;
  connect(options?: { onlyIfTrusted?: boolean }): Promise<{ publicKey: WalletSigner["publicKey"] }>;
  disconnect(): Promise<void>;
  on?(event: "connect" | "disconnect" | "accountChanged", handler: (key?: WalletSigner["publicKey"]) => void): void;
  off?(event: "connect" | "disconnect" | "accountChanged", handler: (key?: WalletSigner["publicKey"]) => void): void;
}

declare global {
  interface Window {
    solana?: InjectedWallet;
    phantom?: { solana?: InjectedWallet };
  }
}

type WalletState = {
  connected: boolean;
  connecting: boolean;
  address: string | null;
  signer: InjectedWallet | null;
  error: string | null;
  config: ChainConfig;
  connect(): Promise<string | null>;
  disconnect(): Promise<void>;
  setCluster(cluster: ClusterName): void;
  setRpcUrl(url: string): void;
};

const Context = createContext<WalletState | null>(null);
const STORAGE_KEY = "still-here-chain-config-v1";

function findWallet(): InjectedWallet | null {
  if (typeof window === "undefined") return null;
  return window.phantom?.solana || window.solana || null;
}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [signer, setSigner] = useState<InjectedWallet | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [config, setConfig] = useState<ChainConfig>(() => initialChainConfig({
    NEXT_PUBLIC_SOLANA_CLUSTER: process.env.NEXT_PUBLIC_SOLANA_CLUSTER,
    NEXT_PUBLIC_SOLANA_RPC_URL: process.env.NEXT_PUBLIC_SOLANA_RPC_URL,
    NEXT_PUBLIC_VAULT_PROGRAM_ID: process.env.NEXT_PUBLIC_VAULT_PROGRAM_ID,
  }));

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) return;
    try {
      const parsed = JSON.parse(stored) as ChainConfig;
      if (parsed.cluster && parsed.rpcUrl && parsed.programId) setConfig(parsed);
    } catch {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  }, [config]);

  useEffect(() => {
    const provider = findWallet();
    if (!provider) return;
    const accountChanged = (key?: WalletSigner["publicKey"]) => {
      setAddress(key?.toBase58() || null);
      setSigner(key ? provider : null);
    };
    const disconnected = () => { setAddress(null); setSigner(null); };
    provider.on?.("accountChanged", accountChanged);
    provider.on?.("disconnect", disconnected);
    void provider.connect({ onlyIfTrusted: true }).then(({ publicKey }) => {
      setSigner(provider); setAddress(publicKey.toBase58());
    }).catch(() => undefined);
    return () => {
      provider.off?.("accountChanged", accountChanged);
      provider.off?.("disconnect", disconnected);
    };
  }, []);

  const connect = useCallback(async () => {
    const provider = findWallet();
    if (!provider) {
      setError("No injected Solana wallet was found. Install Phantom or another compatible wallet, then reload.");
      return null;
    }
    setConnecting(true); setError(null);
    try {
      const result = await provider.connect();
      const next = result.publicKey.toBase58();
      setSigner(provider); setAddress(next);
      return next;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Wallet connection was rejected.");
      return null;
    } finally {
      setConnecting(false);
    }
  }, []);

  const disconnect = useCallback(async () => {
    try { await signer?.disconnect(); } finally { setSigner(null); setAddress(null); }
  }, [signer]);

  const value = useMemo<WalletState>(() => ({
    connected: Boolean(address && signer), connecting, address, signer, error, config, connect, disconnect,
    setCluster: (cluster) => setConfig((current) => configForCluster(cluster, current)),
    setRpcUrl: (rpcUrl) => setConfig((current) => ({ ...current, cluster: "custom", rpcUrl })),
  }), [address, config, connect, connecting, disconnect, error, signer]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useWallet() {
  const value = useContext(Context);
  if (!value) throw new Error("WalletProvider missing");
  return value;
}
