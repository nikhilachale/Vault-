# Vault V0 three-minute demo

Prepare two devnet SOL vaults and save all signatures before presenting:

- Vault A is `Active` and already activation-eligible.
- Vault B is `Grace` and will be derived `Claimable` before its segment.

Both must use the same reviewed deployment and the minimum accepted demo periods
(120-second inactivity, 60-second grace). This preparation avoids pretending a
three-minute talk can compress on-chain time. Keep RPC inspection output and a
backup endpoint ready. Do not claim mainnet readiness or privacy.

## 0:00–0:30 — Contract and atomic setup

“Vault V0 holds assets while the owner is active. Inactivity allows anyone to
start activation, then grace gives the owner a final recovery window. After
grace, only the recorded beneficiary can claim.”

Show one setup transaction. Inspect it to prove it contains the separate
`create_vault` and `deposit` instructions in that order and has one signature.
Show `Active`, owner, beneficiary, custody PDA, funded balance, inactivity
period, and grace period through RPC.

## 0:30–1:10 — Permissionless activation, owner control

Inspect Vault A and show that
`Clock.unix_timestamp >= last_check_in + inactivity_period`. Use an unrelated
signer to call `start_activation`.

“The starter can advance the state but cannot redirect or claim the assets.”

Require confirmed `Grace` and a recorded `activation_started_at`. Then have the
owner call `cancel_activation`; require `Active`, a refreshed `last_check_in`,
and no activation time. Point out that an owner check-in would also return an
open vault to `Active`.

## 1:10–1:45 — Derived Claimable and authority rejection

Inspect Vault B. Show persisted `Grace`, then calculate the labelled derived
view from its activation time, grace period, and the on-chain clock. There must
be no persisted `Claimable` enum value.

Attempt `claim` with the unrelated signer and require signer/beneficiary
rejection with unchanged vault and beneficiary balances.

“Anyone can start activation; only this stored beneficiary can claim.”

## 1:45–2:25 — Beneficiary claim and whole balance

Record Vault B's spendable custody balance, including any deliberate extra
deposit. Submit `claim` signed by the beneficiary. Show the confirmed signature,
persisted `Claimed`, `claimed_at`, and the beneficiary increase equal to the
entire pre-claim spendable custody balance.

For SOL, explain that the custody rent reserve remains until the owner closes
the empty post-claim accounts. Do not describe rent as claimable principal.

## 2:25–2:45 — Replay defense

Submit `claim` again as the beneficiary. Require failure and no further value
movement. If time permits, show the owner closing the empty post-claim accounts
and receiving only rent.

## 2:45–3:00 — Boundaries

“Vault V0 supports public SOL, SPL Token, and conventional Token-2022 transfers.
It has no automatic scheduler, and owner recovery remains possible until claim.
This devnet demonstration is not an audit. Confidential Transfers are out of
scope.”

## Recovery rules

- If confirmation stalls, inspect the saved signature and state through the
  backup RPC endpoint.
- If Vault A is not activation-eligible or Vault B is not claimable, switch to a
  separately prepared vault; never fake or backdate on-chain time.
- If setup contains only one instruction, a non-beneficiary claim succeeds, the
  owner cannot recover before claim, or the payout is not the entire spendable
  balance, stop the demo and record a protocol blocker.
