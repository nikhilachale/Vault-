"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { explorerUrl, type ClusterName } from "@/lib/config";
import { shortAddress } from "@/lib/vault-model";
import { Mark } from "./icons";
import { useWallet } from "./wallet";

const CLUSTERS: ClusterName[] = ["devnet", "testnet", "mainnet-beta", "localnet", "custom"];

export function Header() {
  const path = usePathname();
  const wallet = useWallet();
  return <>
    <header>
      <Link className="brand" href="/"><Mark />still here</Link>
      <nav>
        <Link className={path === "/dashboard" ? "active" : ""} href="/dashboard">Vaults</Link>
        <Link className={path === "/claim" ? "active" : ""} href="/claim">Beneficiary</Link>
      </nav>
      <div className="header-actions">
        <details className="network-menu">
          <summary><span className="dot on" />{wallet.config.cluster}</summary>
          <div className="network-panel">
            <label>Solana cluster
              <select value={wallet.config.cluster} onChange={(event) => wallet.setCluster(event.target.value as ClusterName)}>
                {CLUSTERS.map((cluster) => <option value={cluster} key={cluster}>{cluster}</option>)}
              </select>
            </label>
            {wallet.config.cluster === "custom" && <label>RPC endpoint
              <input value={wallet.config.rpcUrl} onChange={(event) => wallet.setRpcUrl(event.target.value)} placeholder="https://…" />
            </label>}
            <small>RPC: {wallet.config.rpcUrl}</small>
            <a href={explorerUrl(wallet.config.programId, wallet.config)} target="_blank" rel="noreferrer">View configured program ↗</a>
          </div>
        </details>
        <button className="wallet" disabled={wallet.connecting} onClick={() => void (wallet.connected ? wallet.disconnect() : wallet.connect())}>
          <span className={wallet.connected ? "dot on" : "dot"} />
          {wallet.connecting ? "Connecting…" : wallet.address ? shortAddress(wallet.address) : "Connect wallet"}
        </button>
      </div>
    </header>
    {wallet.error && <div className="global-error" role="alert">{wallet.error}</div>}
  </>;
}
