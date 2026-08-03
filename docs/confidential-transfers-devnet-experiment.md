# Confidential Transfers devnet experiment

Status: proposed spike; no positive result claimed. Feature flag:
`VAULT_ENABLE_CONFIDENTIAL_TRANSFERS=1` (default off).

## Decision question

Can a vault PDA, after a deadline, initiate a Token-2022 Confidential Transfer to
the fixed recipient without the depositor/owner supplying encryption secrets or
an online signature?

The question separates two authorities that are easy to conflate:

- transfer authority: an on-chain signer such as a PDA via `invoke_signed`;
- confidential proof/decryption capability: off-chain secrets and proof material
  needed by the Token-2022 confidential-transfer flow.

A PDA signature alone may be insufficient. Documentation review is not proof;
the transaction experiment below is decisive.

## Hypotheses

- **H0 (likely blocker):** constructing the transfer requires owner-held
  encryption material or fresh off-chain proofs, so the PDA cannot autonomously
  initiate release after the deadline.
- **H1:** all required proof data can be prepared at deposit time or generated
  without owner secrets, stored safely, and later consumed once by a PDA-signed
  CPI without weakening recipient/amount guarantees.

## Spike design

Use a pinned Solana/Token-2022 toolchain on devnet and a disposable mint. Keep all
code and UI paths gated by the flag; do not alter the ordinary SOL vault.

1. Create a Confidential Transfer-enabled Token-2022 mint and configure auditor
   and auto-approval choices explicitly.
2. Create and configure depositor, PDA-owned vault token account, and recipient
   token accounts. Record which keys configure each account.
3. Deposit a known confidential amount into the PDA-owned account.
4. Remove depositor secrets from the release environment. The release runner may
   have only RPC access, a fee-payer key, public account data, program/IDL, and
   any proof artifacts deliberately committed during deposit.
5. Before deadline, call the vault program and require its deadline rejection.
6. After deadline, have an unrelated fee payer call the vault. The program must
   attempt the Token-2022 CPI using PDA signing only.
7. Confirm the transaction, recipient pending/available balance transition, and
   exact confidential amount using only recipient-side secrets where recipient
   acceptance requires them.
8. Replay and substitution-test caller, destination, mint, token program, proof
   accounts, and proof data. Each must fail without value movement.
9. Repeat from clean setup at least three times and record tool versions,
   transaction signatures, logs, account configuration, and which secrets were
   present in each process.

Include a control that runs the canonical owner-assisted confidential transfer.
This distinguishes infrastructure/configuration failure from the absence of an
autonomous PDA path.

## Pass criteria

Answer **yes** only if all are true:

- three clean after-deadline releases confirm with no depositor/owner encryption
  secret or signature available to the release runner;
- transaction inspection proves the vault PDA authorized the transfer;
- the fixed recipient receives the intended amount and substitution/replay tests
  fail;
- any precomputed proof is bound to the correct one-time transfer and cannot be
  redirected or replayed;
- the exact commands, versions, signatures, logs, and secret-availability matrix
  are reproducible.

Answer **no for the tested design/toolchain** if the canonical control succeeds
but autonomous release requires an absent owner secret, owner signature, or
fresh owner-generated proof. Report the exact failing instruction and logs.

Answer **inconclusive** for configuration, devnet, dependency, or toolchain
failures that also break the control.

## Product decision

- **Yes:** continue only as an opt-in devnet branch and perform threat modeling
  for proof storage, auditor keys, account approval, recipient settlement, and
  replay before considering product integration.
- **No:** keep V0 on public SOL. Consider a keeper/proof service only as a
  different trust model, clearly disclosed; it does not satisfy autonomous PDA
  release.
- **Inconclusive:** fix the experimental setup and rerun. Do not enable or market
  the feature.
