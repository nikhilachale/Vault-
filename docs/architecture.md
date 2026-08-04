# Vault V0 architecture and contract

Status: canonical Phase 1 contract. The on-chain program and clients must
implement the lifecycle and authority boundaries below.

## Purpose

Vault V0 holds one asset type for an owner and one recorded beneficiary at a
time. It supports SOL, SPL Token, and conventional Token-2022 custody. Continued
owner activity keeps the vault active. Inactivity only makes the vault eligible
for an explicit, permissionless activation; it does not itself authorize a
claim.

After activation, a grace period gives the owner another opportunity to return.
The owner may check in, cancel activation, or close and recover the custody
balance at any point before a claim succeeds. Once grace has elapsed, only the
recorded beneficiary can claim.

## Addresses and trust boundaries

```text
owner / beneficiary / activation starter
    | construct and sign transactions; clients are not authorization inputs
    v
Vault V0 program
    | validates signer, PDA, persisted state, asset accounts, and Clock time
    v
Vault PDA ---- custody authority PDA ---- SOL custody or token custody account
    |                                             |
    +-- schedule and identities                   +-- spendable balance
                                                  |
                                  owner recovery or beneficiary claim
```

- Vault PDA: `[b"vault", owner, vault_nonce.to_le_bytes()]`
- Custody-authority PDA: `[b"authority", vault]`
- Token custody account: `[b"custody", vault]`
- Solana's `Clock` sysvar is the time authority. Browser, RPC wall-clock, and
  transaction-supplied timestamps never authorize a transition.
- RPC providers transport and report transactions; they are not trusted for
  signer, time, state, destination, mint, or amount authorization.

## State

The vault account stores:

- version, PDA bump, and owner-chosen `vault_nonce`;
- `owner` and `beneficiary` public keys;
- `asset_mint` (`Pubkey::default()` for SOL) and `custody_account`;
- `created_at` and `last_check_in`;
- `inactivity_period` and `grace_period`;
- optional `activation_started_at` and `claimed_at`; and
- one status enum value: `Active`, `Grace`, `Claimed`, or `Cancelled`.

`Cancelled` is assigned by an owner close/recovery instruction immediately
before that same instruction closes the vault account. A successful close leaves
no surviving vault account with `Cancelled`; `cancel_activation` instead returns
the vault to `Active`.

`Claimable` is a derived view, not a persisted status:

```text
status == Grace
and activation_started_at is present
and Clock.unix_timestamp >= activation_started_at + grace_period
```

Similarly, an `Active` vault is activation-eligible when:

```text
Clock.unix_timestamp >= last_check_in + inactivity_period
```

All additions are checked. Inactivity is 120 seconds through ten years; grace
is 60 seconds through one year.

## Lifecycle

```text
create + deposit in one user transaction
              |
              v
           Active -- inactivity elapsed --> activation-eligible Active
              ^                                  |
              |                     anyone: start_activation
              |                                  v
              +-- owner check-in/cancel ------ Grace
              |                                  |
              |                         grace elapsed
              |                                  v
              +-- owner check-in/cancel -- derived Claimable
                                                 |
                                   beneficiary-only claim
                                                 v
                                              Claimed

Active, Grace, or derived Claimable -- owner close/recover --> closed
Claimed -- owner closes empty custody/state accounts and recovers rent --> closed
```

There is no automatic transition and no scheduler. Inactivity eligibility,
grace completion, and `Claimable` are predicates evaluated when an instruction
runs. `start_activation` can be submitted by anyone, but permissionless
activation never grants the starter a right to claim or select a destination.

An owner `check_in` while `Active`, `Grace`, or derived `Claimable` resets
`last_check_in` to the current on-chain time, clears `activation_started_at`, and
returns the vault to `Active`. `cancel_activation` is available in `Grace`,
including when claimable, and performs the same reset. Whichever valid owner
recovery or beneficiary claim transaction confirms first determines the result.

## Instruction, authority, and state requirements

“Owner” and “beneficiary” below mean the keys stored in the vault. Every signer
requirement is enforced on-chain. Account constraints also re-derive the vault
PDA and bind custody, mint, token program, and token authorities where relevant.

| Instruction | Required signer / authority | Required state and accounts | Result |
| --- | --- | --- | --- |
| `create_vault(vault_nonce, inactivity_period, grace_period)` | Owner signs and pays rent; beneficiary is an identity account and need not sign | New SOL vault and SOL custody PDAs; valid schedule; owner differs from beneficiary; System Program | Creates an empty `Active` SOL vault; `last_check_in = now` |
| `create_token_vault(vault_nonce, inactivity_period, grace_period)` | Owner signs and pays rent; beneficiary need not sign | New vault and token-custody PDAs; valid schedule; supported SPL Token or conventional Token-2022 mint and matching token program; owner differs from beneficiary | Creates an empty `Active` token vault and PDA-owned custody token account |
| `deposit(amount)` | Stored owner signs and funds the transfer | `Active` or `Grace`, including derived `Claimable`; SOL vault; positive amount; bound SOL custody and System Program | Adds SOL; status and timers do not change |
| `deposit_token(amount)` | Stored owner signs and owns the source token account | `Active` or `Grace`, including derived `Claimable`; positive amount; source, custody, mint, custody authority, and token program all match | Adds tokens; status and timers do not change |
| `check_in()` | Stored owner signs | `Active` or `Grace`, including derived `Claimable` | Sets `Active`, updates `last_check_in`, clears activation time |
| `start_activation()` | Any transaction signer | `Active`; `now >= last_check_in + inactivity_period` | Sets `Grace` and records `activation_started_at = now` |
| `cancel_activation()` | Stored owner signs | `Grace`, including derived `Claimable` | Sets `Active`, updates `last_check_in`, clears activation time |
| `update_beneficiary()` | Stored owner signs; new beneficiary need not sign | `Active`; new beneficiary differs from owner | Replaces beneficiary and resets the inactivity timer |
| `update_schedule(inactivity_period, grace_period)` | Stored owner signs | `Active`; both periods within bounds and checked | Replaces schedule and resets the inactivity timer |
| `claim()` | Stored beneficiary signs and receives SOL | SOL vault in `Grace`; activation time present; grace elapsed; nonempty spendable custody | Sets `Claimed`, records `claimed_at`, transfers the entire spendable SOL custody balance to beneficiary |
| `claim_token()` | Stored beneficiary signs and owns destination token account | Token vault in `Grace`; activation time present; grace elapsed; nonempty custody; destination, custody, mint, authority, and token program match | Sets `Claimed`, records `claimed_at`, transfers the entire custody token amount to beneficiary's destination |
| `close_vault()` | Stored owner signs and receives recovery/rent | SOL vault in any unclaimed open state (`Active` or `Grace`, including derived `Claimable`); bound custody | Recovers all spendable SOL to owner and closes vault/custody accounts to owner |
| `close_token_vault()` | Stored owner signs; refund token account is owned by owner | Token vault in any unclaimed open state; matching custody, refund, mint, authority, and token program | Recovers the entire token balance, closes token custody, and closes vault state; rent returns to owner |
| `close_claimed_vault()` | Stored owner signs | `Claimed` SOL vault; custody contains only its required rent reserve | Closes empty post-claim state/custody accounts and returns rent to owner; no claimed assets are recoverable |
| `close_claimed_token_vault()` | Stored owner signs | `Claimed` token vault; custody token amount is zero; matching mint, authority, and token program | Closes empty token custody and vault state; rent returns to owner |

The create and deposit operations are intentionally separate program
instructions. User-facing creation must place the matching pair in one Solana
transaction (`create_vault` + `deposit`, or `create_token_vault` +
`deposit_token`). Transaction atomicity then prevents a partial user outcome if
either instruction fails. Later deposits remain allowed while the vault is open.

## Custody and claim amount

Claims and owner recovery use a whole-balance policy:

- SOL: transfer every lamport in the program-owned custody account above the
  rent-exempt reserve needed to keep that account alive until it is closed.
- Tokens: transfer the custody token account's entire token amount. Token-account
  rent remains until the owner closes the empty post-claim account.

Consequently, unsolicited deposits to the canonical custody account are part of
the spendable custody balance. The recorded deposit amount is not a payout cap.
A claim is successful at most once because status becomes `Claimed` before the
transfer completes; Solana instruction atomicity rolls back both state and value
if the transfer fails.

## Asset support

- SOL is held in the program-owned SOL custody PDA.
- SPL Token and Token-2022 use Anchor's token interface and a token account owned
  by the custody-authority PDA.
- “Conventional Token-2022” means a transferable mint whose movement uses the
  standard `transfer_checked` account set and ordinary amount semantics.
- Extensions that require extra accounts, callbacks, proof generation, hidden
  balances, or different settlement semantics are not supported. This includes
  Confidential Transfers and transfer-hook-dependent transfers.

Clients must identify the mint's owning token program and build the matching
accounts. Supporting the Token-2022 program ID does not imply support for every
Token-2022 extension.

## Contract invariants

- Inactivity alone never pays assets or persists `Claimable`.
- Activation cannot start before the inactivity boundary; equality succeeds.
- Anyone may start activation, but only the owner can reset/cancel it and only
  the beneficiary can claim.
- A claim cannot succeed before the grace boundary; equality succeeds.
- The claimant and destination cannot be substituted.
- The owner can recover the vault until a beneficiary claim confirms.
- A successful claim moves the entire spendable custody balance exactly once.
- Failed instructions leave program state and custody value unchanged, apart
  from the submitting fee payer's transaction fee.
- Client time, RPC time, and UI state are never authorization inputs.
- PDA, owner, beneficiary, custody, mint, token authority, and token program
  relationships are validated on-chain.

## Integration surface

The implementation-neutral scenarios in `test-support/lifecycle-cases.tsv` and
the executable oracle in `test-support/lifecycle_model.py` cover this lifecycle.
An adapter used by validator or devnet tests must map its actual IDL and account
names to the commands in `docs/devnet-runbook.md`; model tests do not prove CPI,
PDA, rent, or deployed-bytecode behavior.

## Privacy boundary

Vault V0 transactions, accounts, balances, identities, and timing are public.
Confidential Transfers are out of scope, not feature-flagged product behavior.
The separate experiment document records only a possible future research path
and must not be presented as Vault V0 support.
