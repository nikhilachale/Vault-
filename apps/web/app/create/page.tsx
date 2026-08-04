"use client";

import { useState } from "react";
import Link from "next/link";
import { createChainClient, hasOnChainSdk, TIMER_SECONDS, type TimerPreset } from "@/lib/sdk-adapter";
import { useWallet } from "@/components/wallet";
import { TransactionStatus, type TxView } from "@/components/transaction";
import { parseSolAmount, shortAddress } from "@/lib/vault-model";

const labels = ["Asset", "Beneficiary", "Schedule", "Review", "Create"];
const timers: TimerPreset[] = ["90d", "180d", "365d", "demo-2m"];
const graceOptions = [{ label: "1 day", seconds: 86_400 }, { label: "7 days", seconds: 604_800 }, { label: "30 days", seconds: 2_592_000 }, { label: "Demo · 1 minute", seconds: 60 }];

function timerLabel(timer: TimerPreset) { return timer.startsWith("demo") ? `Demo · ${TIMER_SECONDS[timer] / 60} minutes` : timer.replace("d", " days"); }

export default function Create() {
  const [step, setStep] = useState(1);
  const [amount, setAmount] = useState("");
  const [beneficiary, setBeneficiary] = useState("");
  const [timer, setTimer] = useState<TimerPreset>("365d");
  const [grace, setGrace] = useState(2_592_000);
  const [tx, setTx] = useState<TxView>({ state: "idle" });
  const wallet = useWallet();

  let inputError = "";
  try { if (amount) parseSolAmount(amount); } catch (cause) { inputError = cause instanceof Error ? cause.message : "Invalid amount."; }
  if (beneficiary && (beneficiary.length < 32 || beneficiary.length > 44)) inputError ||= "Enter a complete Solana beneficiary address.";

  async function create() {
    if (!wallet.connected || !wallet.signer || !wallet.address) { await wallet.connect(); return; }
    if (!hasOnChainSdk()) { setTx({ state: "error", message: "The Phase 3 on-chain SDK client is not installed. No transaction was constructed." }); return; }
    try {
      const lamports = parseSolAmount(amount);
      const client = createChainClient(wallet.config, wallet.signer);
      setTx({ state: "signing" });
      const confirmed = await client.createAndDepositSol({ beneficiary, amountLamports: lamports, inactivityPeriodSeconds: TIMER_SECONDS[timer], gracePeriodSeconds: grace }, { onSubmitted: (signature) => setTx({ state: "confirming", signature }) });
      setTx({ state: "refreshing", signature: confirmed.signature });
      await client.discoverVaults({ wallet: wallet.address, includeHistory: true });
      setTx({ state: "success", signature: confirmed.signature, message: "Create + deposit confirmed. The new vault was read back from chain." });
    } catch (cause) {
      setTx((current) => ({ state: "error", signature: current.signature, message: cause instanceof Error ? cause.message : "Create + deposit was not confirmed." }));
    }
  }

  const canContinue = step === 1 ? Boolean(amount && !inputError) : step === 2 ? Boolean(beneficiary && !inputError && beneficiary !== wallet.address) : true;
  return <main className="flow">
    <div className="flow-head"><Link href="/dashboard">← Vaults</Link><span>New SOL vault · {wallet.config.cluster}</span><span>Step {step} of 5</span></div>
    <div className="progress">{labels.map((label, index) => <button key={label} disabled={index + 1 > step} className={step >= index + 1 ? "done" : ""} onClick={() => setStep(index + 1)}><i>{step > index + 1 ? "✓" : index + 1}</i><span>{label}</span></button>)}</div>
    <section className="wizard-card">
      {step === 1 && <><p className="section-kicker">01 · Choose an asset</p><h1>How much SOL will the vault hold?</h1><p>Creation and deposit are submitted together through the SDK. Assets move to the program-derived custody account only after wallet approval.</p><label>Amount<div className="amount"><input value={amount} placeholder="0.00" onChange={(event) => setAmount(event.target.value)} inputMode="decimal" /><span>SOL</span></div></label><div className="balance">Wallet balance <b>Read by your wallet before signing</b></div></>}
      {step === 2 && <><p className="section-kicker">02 · Beneficiary</p><h1>Who may receive it?</h1><p>Only this exact Solana address can claim after activation and grace. The public activation starter cannot redirect funds.</p><label>Beneficiary wallet<input className="field" value={beneficiary} onChange={(event) => setBeneficiary(event.target.value.trim())} placeholder="Solana address" /></label>{beneficiary === wallet.address && <div className="notice amber">The owner cannot also be the beneficiary.</div>}</>}
      {step === 3 && <><p className="section-kicker">03 · Inactivity + grace</p><h1>Choose both on-chain periods.</h1><p>First, inactivity must fully elapse. Then someone starts activation and a separate grace period begins. The owner can recover during grace.</p><h3>Inactivity period</h3><div className="timer-grid">{timers.map((value) => <button type="button" className={timer === value ? "selected" : ""} onClick={() => setTimer(value)} key={value}><b>{value.startsWith("demo") ? value.split("-")[1] : value.replace("d", "")}</b><span>{value.startsWith("demo") ? "DEMO" : "DAYS"}</span></button>)}</div><h3>Owner recovery grace</h3><div className="timer-grid grace-grid">{graceOptions.map((option) => <button type="button" className={grace === option.seconds ? "selected" : ""} onClick={() => setGrace(option.seconds)} key={option.seconds}><b>{option.label.split(" ")[0]}</b><span>{option.label.includes("Demo") ? "DEMO MIN" : option.label.split(" ")[1].toUpperCase()}</span></button>)}</div>{(timer.startsWith("demo") || grace === 60) && <div className="notice amber">Demo periods are for development clusters only. The program still uses chain time and enforces its configured minimums.</div>}</>}
      {step === 4 && <><p className="section-kicker">04 · Review</p><h1>Verify every value.</h1><div className="review"><div><span>Deposit</span><b>{amount || "—"} SOL</b></div><div><span>Beneficiary</span><b>{beneficiary ? shortAddress(beneficiary) : "Not entered"}</b></div><div><span>Inactivity</span><b>{timerLabel(timer)}</b></div><div><span>Grace after activation</span><b>{graceOptions.find((option) => option.seconds === grace)?.label}</b></div><div><span>Cluster</span><b>{wallet.config.cluster}</b></div></div><div className="notice">The owner may update or cancel while Active. Updating resets inactivity. During Grace, the owner may recover. After Grace, only the beneficiary may claim.</div></>}
      {step === 5 && <><p className="section-kicker">05 · Create + deposit</p><h1>Approve the on-chain transaction.</h1><p>The SDK derives protocol accounts and builds the atomic create + deposit transaction. This UI never accepts or stores private keys.</p><div className="final-mark">◎<b>{amount || "0"} SOL</b><span>{timerLabel(timer)} inactivity + {graceOptions.find((option) => option.seconds === grace)?.label} grace</span></div><TransactionStatus tx={tx} config={wallet.config} onClose={() => setTx({ state: "idle" })} />{tx.state === "success" && <Link className="button ghost wide" href="/dashboard">View refreshed vaults →</Link>}</>}
      {inputError && step < 4 && <div className="notice amber" role="alert">{inputError}</div>}
      <div className="wizard-actions">{step > 1 && <button className="button ghost" onClick={() => setStep(step - 1)}>Back</button>}<button className="button primary" disabled={step < 5 && !canContinue || tx.state === "signing" || tx.state === "confirming" || tx.state === "refreshing"} onClick={() => step < 5 ? setStep(step + 1) : void create()}>{step === 5 ? wallet.connected ? "Review & sign" : "Connect wallet" : "Continue"} →</button></div>
    </section>
  </main>;
}
