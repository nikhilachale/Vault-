# Vault V0

Vault V0 is an Anchor program for transparent, inactivity-based custody of SOL,
SPL Tokens, and conventional Token-2022 assets. Confidential Transfers are out
of scope.

## Contract summary

- Vault PDA: `[b"vault", owner, vault_nonce.to_le_bytes()]`
- Custody-authority PDA: `[b"authority", vault]`
- Token custody account: `[b"custody", vault]`
- Persisted statuses: `Active`, `Grace`, `Claimed`, and `Cancelled`
- Derived state: `Claimable` means a `Grace` vault for which
  `now >= activation_started_at + grace_period`; it is never stored

An `Active` vault becomes activation-eligible after its inactivity period.
Anyone may call `start_activation`, which records the current on-chain time and
moves the vault into `Grace`. During `Grace`, the owner can check in or cancel
activation; the owner can close and recover any open vault until a claim
confirms. Once grace has elapsed, only the recorded beneficiary may claim. A
successful claim transfers the entire spendable custody balance and persists
`Claimed`.

Vault creation and funding are separate program instructions. A client should
bundle the matching create and deposit instructions into one user transaction
so an intended funded vault is created atomically.

The minimum inactivity period is 120 seconds and the minimum grace period is 60
seconds. Maximums are ten years and one year respectively. Timestamp arithmetic
is checked.

SOL uses `create_vault`, `deposit`, `claim`, and `close_vault`; tokens use the
parallel `*_token` instructions because their account validation and CPI account
sets differ. Token-2022 support is limited to conventional transferable mints
that work with the standard token-interface account set. Extensions requiring
additional accounts or proof material, including transfer hooks and
Confidential Transfers, are outside the Vault V0 contract.

See [the architecture contract](docs/architecture.md) for the complete lifecycle,
instruction authorities, state requirements, and custody rules.

## Product prototype

The Next.js prototype is in `apps/web`; protocol-facing types and builders are
in `packages/sdk` and are generated from the Anchor IDL. The program and
`docs/architecture.md` remain the canonical definition of Vault V0 behavior.

```bash
npm install
npm run dev
npm test
npm run typecheck
npm run build
```

## Development

```sh
cargo test --workspace
cargo check --workspace --features vault/idl-build
bash scripts/check-integration-artifacts.sh
```

Architecture, limitations, the devnet runbook, lifecycle fixtures, and the demo
script are in `docs/`, `scripts/`, and `test-support/`.
