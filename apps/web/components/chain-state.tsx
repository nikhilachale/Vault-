"use client";

import { useEffect, useState } from "react";
import { explorerUrl, type ChainConfig } from "@/lib/config";
import { canAct, displayStatus, formatAssetAmount, nextBoundary, shortAddress, type ChainVault } from "@/lib/vault-model";
import type { VaultSdkClient } from "@/lib/sdk-adapter";
import { TransactionStatus } from "./transaction";
import { useTransaction } from "@/hooks/use-transaction";

function duration(seconds: number): string {
  if (seconds >= 86_400 && seconds % 86_400 === 0) return `${seconds / 86_400} days`;
  if (seconds >= 3_600 && seconds % 3_600 === 0) return `${seconds / 3_600} hours`;
  return `${Math.round(seconds / 60)} minutes`;
}

function timestamp(value: number): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value * 1000));
}

function Countdown({ boundary, chainUnixTime, observedAt }: { boundary: number; chainUnixTime: number; observedAt: number }) {
  const [tick, setTick] = useState(0);
  useEffect(() => { const id = window.setInterval(() => setTick((value) => value + 1), 1_000); return () => window.clearInterval(id); }, []);
  const estimatedChainNow = chainUnixTime + Math.max(0, Math.floor((Date.now() - observedAt) / 1000));
  const remaining = Math.max(0, boundary - estimatedChainNow);
  const days = Math.floor(remaining / 86_400);
  const hours = Math.floor((remaining % 86_400) / 3_600);
  const minutes = Math.floor((remaining % 3_600) / 60);
  const seconds = remaining % 60;
  void tick;
  return <div className="countdown compact" aria-label={`${remaining} seconds remaining`}>
    <div><b>{days}</b><span>DAYS</span></div><i>:</i>
    <div><b>{hours.toString().padStart(2, "0")}</b><span>HOURS</span></div><i>:</i>
    <div><b>{minutes.toString().padStart(2, "0")}</b><span>MIN</span></div><i>:</i>
    <div><b>{seconds.toString().padStart(2, "0")}</b><span>SEC</span></div>
  </div>;
}

function statusCopy(status: ReturnType<typeof displayStatus>) {
  switch (status) {
    case "active": return ["Active", "The owner can check in, update, or cancel. Claiming is not available."];
    case "activation-eligible": return ["Activation eligible", "The inactivity period elapsed. Any connected wallet may start the on-chain grace period; nobody can claim yet."];
    case "grace": return ["Grace", "Activation started. The owner can recover by cancelling activation; the beneficiary cannot claim until grace fully elapses."];
    case "claimable": return ["Claimable", "The on-chain grace deadline elapsed. Only the recorded beneficiary can receive the assets."];
    case "claimed": return ["Claimed", "The program recorded a completed beneficiary claim."];
    case "cancelled": return ["Cancelled", "The owner cancelled this vault and the program refunded its remaining assets."];
  }
}

export function VaultCard({ vault, chainUnixTime, observedAt, wallet, client, config, refresh }: { vault: ChainVault; chainUnixTime: number; observedAt: number; wallet: string; client: VaultSdkClient; config: ChainConfig; refresh(): Promise<void> }) {
  const status = displayStatus(vault);
  const boundary = nextBoundary(vault);
  const [title, copy] = statusCopy(status);
  const { tx, run, clear } = useTransaction(refresh);
  const [editing, setEditing] = useState<"beneficiary" | "schedule" | null>(null);
  const [beneficiary, setBeneficiary] = useState(vault.beneficiary);
  const [inactivity, setInactivity] = useState(String(Math.round(vault.inactivityPeriodSeconds / 86_400)));
  const [grace, setGrace] = useState(String(Math.round(vault.gracePeriodSeconds / 86_400)));
  const isOwner = wallet === vault.owner;
  const isBeneficiary = wallet === vault.beneficiary;

  const action = (operation: Parameters<typeof run>[0], success: string) => void run(operation, success);
  return <article className={`vault-card status-${status}`}>
    <div className="status-top">
      <span className={`tag ${status === "active" ? "green" : status === "grace" || status === "activation-eligible" || status === "claimable" ? "amber" : ""}`}>{title.toUpperCase()}</span>
      <a href={explorerUrl(vault.address, config)} target="_blank" rel="noreferrer">{shortAddress(vault.address)} ↗</a>
    </div>
    <div className="vault-summary">
      <div><h2>{formatAssetAmount(vault)} <small>{vault.asset.symbol || "TOKEN"}</small></h2><p>{copy}</p></div>
      <div className="role-pill">{isOwner ? "Owner" : isBeneficiary ? "Beneficiary" : "Public trigger"}</div>
    </div>
    {boundary && <>
      <Countdown boundary={boundary} chainUnixTime={chainUnixTime} observedAt={observedAt} />
      <p className="clock-note">Display estimate from chain time observed at refresh. The Solana Clock sysvar—not this countdown—governs authorization.</p>
    </>}
    <div className="vault-details">
      <div><span>Owner</span><b>{shortAddress(vault.owner)}</b></div>
      <div><span>Beneficiary</span><b>{shortAddress(vault.beneficiary)}</b></div>
      <div><span>Inactivity</span><b>{duration(vault.inactivityPeriodSeconds)}</b></div>
      <div><span>Grace</span><b>{duration(vault.gracePeriodSeconds)}</b></div>
      <div><span>Last confirmed check-in</span><b>{timestamp(vault.lastCheckInAt)}</b></div>
      {vault.activationStartedAt && <div><span>Activation started</span><b>{timestamp(vault.activationStartedAt)}</b></div>}
      {vault.claimedAt && <div><span>Claimed</span><b>{timestamp(vault.claimedAt)}</b></div>}
    </div>
    <div className="vault-actions">
      {canAct("checkIn", vault, wallet) && <button className="button primary" onClick={() => action((onSubmitted) => client.checkIn(vault.address, { onSubmitted }), "Check-in confirmed. The timer and vault were refreshed from chain.")}>Check in</button>}
      {canAct("startActivation", vault, wallet) && <button className="button primary" onClick={() => action((onSubmitted) => client.startActivation(vault.address, { onSubmitted }), "Activation confirmed. The grace period is now on chain.")}>Start grace period</button>}
      {canAct("recover", vault, wallet) && <button className="button primary" onClick={() => action((onSubmitted) => client.cancelActivation(vault.address, { onSubmitted }), "Recovery confirmed. The vault is Active with a restarted inactivity timer.")}>Recover vault</button>}
      {canAct("claim", vault, wallet) && <button className="button primary" onClick={() => action((onSubmitted) => client.claim(vault.address, { onSubmitted }), "Claim confirmed. The beneficiary destination and vault were refreshed from chain.")}>Claim assets</button>}
      {canAct("update", vault, wallet) && <>
        <button className="button ghost" onClick={() => setEditing(editing === "beneficiary" ? null : "beneficiary")}>Update beneficiary</button>
        <button className="button ghost" onClick={() => setEditing(editing === "schedule" ? null : "schedule")}>Update schedule</button>
      </>}
      {canAct("cancel", vault, wallet) && <button className="button danger-button" onClick={() => {
        if (window.confirm("Cancel this vault and refund its remaining assets to the owner? This cannot be undone.")) action((onSubmitted) => client.cancelAndRefund(vault.address, { onSubmitted }), "Cancellation confirmed. Remaining assets were refunded according to the program.");
      }}>Cancel & refund</button>}
    </div>
    {editing === "beneficiary" && <form className="inline-form" onSubmit={(event) => { event.preventDefault(); action((onSubmitted) => client.updateBeneficiary(vault.address, beneficiary, { onSubmitted }), "Beneficiary update confirmed. The inactivity timer restarted on chain."); }}>
      <label>New beneficiary<input className="field" value={beneficiary} onChange={(event) => setBeneficiary(event.target.value.trim())} /></label>
      <button className="button primary" type="submit">Review & sign update</button>
    </form>}
    {editing === "schedule" && <form className="inline-form schedule-form" onSubmit={(event) => { event.preventDefault(); action((onSubmitted) => client.updateSchedule(vault.address, { inactivityPeriodSeconds: Number(inactivity) * 86_400, gracePeriodSeconds: Number(grace) * 86_400 }, { onSubmitted }), "Schedule update confirmed. Both periods and the restarted timer were refreshed from chain."); }}>
      <label>Inactivity days<input className="field" type="number" min="1" value={inactivity} onChange={(event) => setInactivity(event.target.value)} /></label>
      <label>Grace days<input className="field" type="number" min="1" value={grace} onChange={(event) => setGrace(event.target.value)} /></label>
      <button className="button primary" type="submit">Review & sign update</button>
    </form>}
    <TransactionStatus tx={tx} config={config} onClose={clear} />
  </article>;
}
