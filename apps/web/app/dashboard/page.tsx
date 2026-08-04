"use client";

import Link from "next/link";
import { VaultCard } from "@/components/chain-state";
import { useVaults, unavailableMessage } from "@/hooks/use-vaults";

export default function Dashboard() {
  const state = useVaults();
  const open = state.vaults.filter((vault) => vault.status === "active" || vault.status === "grace");
  const history = state.vaults.filter((vault) => vault.status === "claimed" || vault.status === "cancelled");

  return <main className="dashboard">
    <div className="dash-title">
      <div><p className="section-kicker">Chain workspace · {state.config.cluster}</p><h1>Your vaults.</h1><p>Owner, beneficiary, and public-trigger views are derived from confirmed program accounts.</p></div>
      <div className="title-actions"><button className="button ghost" disabled={!state.connected || state.loading} onClick={() => void state.refresh()}>↻ Refresh chain</button><Link className="button primary" href="/create">＋ New vault</Link></div>
    </div>
    {!state.connected && <section className="empty-state"><span>◎</span><h2>Connect a Solana wallet</h2><p>We’ll discover every vault where this address is owner or beneficiary. Public activation triggers appear once eligible vaults are known.</p><button className="button primary" onClick={() => void state.connect()}>Connect wallet</button></section>}
    {state.connected && !state.sdkReady && <section className="integration-state"><p className="section-kicker">SDK dependency</p><h2>On-chain client not available</h2><p>{unavailableMessage(state.error)}</p><p>The UI is intentionally not constructing protocol accounts itself. It will activate when the connected <code>createVaultWebClient</code> adapter is available.</p></section>}
    {state.connected && state.sdkReady && state.loading && state.chainUnixTime === null && <section className="empty-state"><span className="loader" /><h2>Reading program accounts…</h2><p>Querying {state.config.rpcUrl}</p></section>}
    {state.connected && state.sdkReady && state.error && <div className="notice amber" role="alert">{state.error}</div>}
    {state.connected && state.sdkReady && !state.loading && state.vaults.length === 0 && <section className="empty-state"><span>◇</span><h2>No vaults found</h2><p>No current or historical vault accounts were returned for this address on {state.config.cluster}.</p><Link className="button primary" href="/create">Create your first vault</Link></section>}
    {state.chainUnixTime !== null && open.length > 0 && <section className="vault-list"><div className="list-title"><h2>Open vaults <span>{open.length}</span></h2><p>Lifecycle labels are derived using chain time returned by the SDK.</p></div>{open.map((vault) => <VaultCard key={vault.address} vault={vault} chainUnixTime={state.chainUnixTime!} observedAt={state.observedAt} wallet={state.address!} client={state.client!} config={state.config} refresh={state.refresh} />)}</section>}
    {state.chainUnixTime !== null && history.length > 0 && <section className="vault-list history"><div className="list-title"><h2>Claimed & cancelled <span>{history.length}</span></h2><p>Historical discovery depends on the SDK’s indexed event/signature strategy because cancelled accounts may be closed.</p></div>{history.map((vault) => <VaultCard key={vault.address} vault={vault} chainUnixTime={state.chainUnixTime!} observedAt={state.observedAt} wallet={state.address!} client={state.client!} config={state.config} refresh={state.refresh} />)}</section>}
  </main>;
}
