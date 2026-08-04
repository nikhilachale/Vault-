"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createChainClient, hasOnChainSdk, SdkUnavailableError, type VaultSdkClient } from "@/lib/sdk-adapter";
import type { ChainVault } from "@/lib/vault-model";
import { useWallet } from "@/components/wallet";

export function useVaults() {
  const wallet = useWallet();
  const [vaults, setVaults] = useState<ChainVault[]>([]);
  const [chainUnixTime, setChainUnixTime] = useState<number | null>(null);
  const [observedAt, setObservedAt] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);

  const clientResult = useMemo<{ client: VaultSdkClient | null; error: string | null }>(() => {
    if (!wallet.signer || !hasOnChainSdk()) return { client: null, error: null };
    try { return { client: createChainClient(wallet.config, wallet.signer), error: null }; }
    catch (cause) { return { client: null, error: cause instanceof Error ? cause.message : "Could not initialize the vault SDK." }; }
  }, [wallet.config, wallet.signer]);
  const client = clientResult.client;

  const refresh = useCallback(async () => {
    if (!client || !wallet.address) { setVaults([]); setChainUnixTime(null); setError(clientResult.error); return; }
    const id = ++request.current;
    setLoading(true); setError(null);
    try {
      const result = await client.discoverVaults({ wallet: wallet.address, includeHistory: true });
      if (id !== request.current) return;
      setVaults(result.vaults); setChainUnixTime(result.chainUnixTime); setObservedAt(Date.now());
    } catch (cause) {
      if (id === request.current) setError(cause instanceof Error ? cause.message : "Could not read vault accounts from this RPC endpoint.");
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [client, clientResult.error, wallet.address]);

  useEffect(() => { void refresh(); }, [refresh]);

  return {
    ...wallet, client, vaults, chainUnixTime, observedAt, loading, error,
    sdkReady: hasOnChainSdk(), refresh,
  };
}

export function unavailableMessage(error?: string | null): string {
  return error || new SdkUnavailableError().message;
}
