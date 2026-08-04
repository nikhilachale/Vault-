"use client";

import { explorerUrl, type ChainConfig } from "@/lib/config";

export type TxState = "idle" | "signing" | "confirming" | "refreshing" | "success" | "error";
export interface TxView { state: TxState; signature?: string; message?: string }

export function TransactionStatus({ tx, config, success = "Transaction confirmed and chain state refreshed.", onClose }: { tx: TxView; config: ChainConfig; success?: string; onClose?(): void }) {
  if (tx.state === "idle") return null;
  const title = {
    signing: "Approve in your wallet",
    confirming: "Submitted — awaiting confirmation",
    refreshing: "Confirmed — refreshing from chain",
    success: "Confirmed on Solana",
    error: "Transaction not completed",
    idle: "",
  }[tx.state];
  const detail = tx.message || ({
    signing: "Review every account and instruction before signing.",
    confirming: "Do not submit again while this signature is pending.",
    refreshing: "Reading the confirmed vault account and chain clock.",
    success,
    error: "No confirmed state change was observed.",
    idle: "",
  }[tx.state]);
  return <div className={`tx ${tx.state}`} role="status">
    <span className="tx-icon">{tx.state === "success" ? "✓" : tx.state === "error" ? "!" : ""}</span>
    <div><strong>{title}</strong><small>{detail}</small>{tx.signature && <a href={explorerUrl(tx.signature, config, "tx")} target="_blank" rel="noreferrer">Signature {tx.signature.slice(0, 12)}… ↗</a>}</div>
    {(tx.state === "success" || tx.state === "error") && <button onClick={onClose} aria-label="Dismiss">×</button>}
  </div>;
}
