# Vault V0 architecture

Status: integration contract for V0. This document does not claim that an on-chain
program or UI has been deployed.

## Purpose

V0 is a time-locked SOL vault. A depositor creates a program-derived vault,
funds it, and names a recipient. Before the deadline nobody may release the
locked balance. At or after the deadline, any transaction signer may submit the
release instruction, but the program must transfer funds only to the recipient
recorded in vault state.

This permissionless _trigger_ is deliberate: availability must not depend on the
depositor returning online. It does not make the caller the beneficiary.

## Components and trust boundaries

```text
browser / CLI
    | constructs and signs transactions; never trusted for authorization
    v
Vault program
    | validates PDA, state, clock, recipient, amount, and replay state
    v
Vault PDA account --------------------------> recipient system account
program-owned state + custody                 receives release

Solana Clock sysvar: canonical deadline time
RPC provider: transport only; its wall clock and simulation are not authority
```

Expected state fields (exact names may differ in the eventual IDL):

- version/discriminator
- depositor public key
- recipient public key
- unlock Unix timestamp
- deposited amount or an unambiguous balance policy
- lifecycle state (`funded` then `released`), if account closure is not the replay guard
- PDA bump and any seed material needed to re-derive the address

## Required instruction behavior

### Create and fund

The program derives the vault PDA from stable, documented seeds, rejects an
already initialized address, validates a future unlock time, and atomically
places the requested lamports under program control. The transaction signer is
the depositor. The recipient need not sign.

### Release

The program re-derives and verifies the vault PDA, reads the on-chain clock,
requires `now >= unlock_at`, requires the supplied destination to equal the
stored recipient, and transfers the releasable balance exactly once. The caller
may be any signer. The program then closes the state/custody account or marks it
released before returning.

### Balance policy

The implementation must choose and test one policy:

1. **Recorded principal:** release exactly the recorded deposit; unsolicited
   lamports follow an explicitly documented close/refund rule.
2. **Entire releasable balance:** release all lamports except any amount needed
   until account closure, then direct closure proceeds according to a documented
   rule.

V0 documentation and UI must not display an exact payout until this is fixed in
the program contract.

## Invariants

- No successful release before the on-chain deadline.
- At the boundary, `now == unlock_at` succeeds.
- Only the stored recipient receives released value.
- A vault can release at most once.
- A malicious caller cannot replace depositor, recipient, vault, system program,
  clock, or instruction-owned accounts.
- Failed instructions leave state and balances unchanged, apart from transaction
  fees paid by the submitting signer.
- Client time, RPC time, and UI state are never authorization inputs.
- Arithmetic and timestamp conversion are checked and cannot wrap.

## Integration surface

The lifecycle harness in `test-support/` defines stable scenario names. An
implementation adapter should expose `create`, `release`, `inspect`, and
`balance` operations and map its actual IDL field names to those concepts. The
devnet scripts intentionally stop when that adapter or required configuration is
missing.

## Privacy boundary

Confidential Transfers are not part of V0. Any experiment must be behind the
`VAULT_ENABLE_CONFIDENTIAL_TRANSFERS=1` feature flag, use separate devnet assets,
and preserve the ordinary SOL path. See
`docs/confidential-transfers-devnet-experiment.md`.
