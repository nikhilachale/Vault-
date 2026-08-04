"use client";

import { VaultCard } from "@/components/chain-state";
import { useVaults, unavailableMessage } from "@/hooks/use-vaults";

export default function Claim() {
  const state = useVaults();
  const assigned = state.address ? state.vaults.filter((vault) => vault.beneficiary === state.address) : [];
  return <main className="claim">
    <section>
      <div className="eyebrow">Beneficiary access · {state.config.cluster}</div>
      <h1>Vaults assigned<br /><em>to your wallet.</em></h1>
      <p>Connect the recorded beneficiary wallet to discover assignments. A vault becomes claimable only after someone starts activation and its full on-chain grace period elapses.</p>
      {!state.connected && <div className="lookup"><span>◎</span><h2>Check your wallet</h2><p>We’ll read public program accounts associated with the connected address. No keys leave your wallet.</p><button className="button primary" onClick={() => void state.connect()}>Connect wallet</button></div>}
      {state.connected && !state.sdkReady && <div className="integration-state"><h2>On-chain client not available</h2><p>{unavailableMessage(state.error)}</p></div>}
      {state.connected && state.sdkReady && state.loading && state.chainUnixTime === null && <div className="lookup"><span className="loader" /><h2>Discovering assignments…</h2></div>}
      {state.connected && state.sdkReady && state.error && <div className="notice amber" role="alert">{state.error}</div>}
      {state.connected && state.sdkReady && !state.loading && assigned.length === 0 && <div className="lookup"><span>◇</span><h2>No assigned vaults found</h2><p>Nothing was returned for this beneficiary on the selected cluster.</p></div>}
      {state.chainUnixTime !== null && assigned.map((vault) => <VaultCard key={vault.address} vault={vault} chainUnixTime={state.chainUnixTime!} observedAt={state.observedAt} wallet={state.address!} client={state.client!} config={state.config} refresh={state.refresh} />)}
    </section>
    <aside><span className="tag">Two-stage protection</span><h2>What happens before a claim</h2><ol><li><b>Activate</b><span>After inactivity elapses, any signer may start grace. The starter never receives funds.</span></li><li><b>Grace</b><span>The owner has the full configured grace period to recover and restart the timer.</span></li><li><b>Claim</b><span>After grace, only the recorded beneficiary can sign and receive the assets.</span></li></ol><div className="notice">The program reads Solana’s Clock sysvar for every lifecycle transition. Dates displayed here are informational.</div></aside>
  </main>;
}
