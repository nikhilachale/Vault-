# Transparent V0A Vault

Anchor program implementing a transparent dead-man-switch custody vault for SOL, SPL Token, and Token-2022. Confidential transfers are intentionally out of scope.

## Addressing and lifecycle

- Vault PDA: `[b"vault", owner, vault_nonce.to_le_bytes()]`
- Custody-authority PDA: `[b"authority", vault]`
- Token custody account: `[b"custody", vault]`
- `Claimable` is deliberately time-derived rather than persisted: a vault in `Grace` becomes claimable at `activation_started_at + grace_period`.
- Persisted statuses are `Active`, `Grace`, `Claimed`, and `Cancelled`.

The minimum inactivity period is 120 seconds and the minimum grace period is 60 seconds. Maximums are ten years and one year respectively. All timestamp math is checked.

The canonical SOL entry points are `create_vault`, `deposit`, `claim`, and `close_vault`. Token custody uses parallel `*_token` entry points because Anchor requires materially different account validation and CPI account sets. After a claim, the owner may reclaim account rent with `close_claimed_vault` or `close_claimed_token_vault` but can never recover claimed assets.

Token-2022 support covers conventional transferable mints through Anchor's token interface. Mints requiring extra extension accounts (for example transfer hooks) are rejected by the underlying token program; confidential transfers are not a dependency.

## Product experience

The Next.js app is isolated in `apps/web`; protocol-facing types and instruction builders live in `packages/sdk` and intentionally do not depend on an Anchor IDL yet.

```bash
npm install
npm run dev
npm test
npm run typecheck
npm run build
```

The UI uses an injected wallet abstraction. Without one, **Demo wallet** provides deterministic local transaction states. Demo timers are clearly labeled simulations; production vault periods should be measured in months or years.

## Development

```sh
cargo test --workspace
cargo check --workspace --features vault/idl-build
bash scripts/check-integration-artifacts.sh
```

Architecture notes, limitations, devnet runbooks, lifecycle fixtures, and demo scripts are available in `docs/`, `scripts/`, and `test-support/`.
