"use client";

import { useCallback, useState } from "react";
import type { ConfirmedTransaction } from "@/lib/sdk-adapter";
import type { TxView } from "@/components/transaction";

export function useTransaction(refresh: () => Promise<void>) {
  const [tx, setTx] = useState<TxView>({ state: "idle" });
  const run = useCallback(async (operation: (onSubmitted: (signature: string) => void) => Promise<ConfirmedTransaction>, success: string) => {
    setTx({ state: "signing" });
    try {
      const confirmed = await operation((signature) => setTx({ state: "confirming", signature }));
      setTx({ state: "refreshing", signature: confirmed.signature });
      await refresh();
      setTx({ state: "success", signature: confirmed.signature, message: success });
      return confirmed;
    } catch (cause) {
      setTx((current) => ({ state: "error", signature: current.signature, message: cause instanceof Error ? cause.message : "The wallet or RPC rejected the transaction." }));
      return null;
    }
  }, [refresh]);
  return { tx, run, clear: () => setTx({ state: "idle" as const }) };
}
