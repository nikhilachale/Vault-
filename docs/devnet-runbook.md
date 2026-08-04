# Vault V0 devnet deployment and lifecycle runbook

This runbook is fail-closed and makes no deployment claim. It requires a real
IDL-aware adapter; the repository's model oracle is not a substitute. Never use
a mainnet keypair, and never commit seed phrases or keypair JSON files.

## Prerequisites

- pinned Solana, Anchor, Rust, and Node toolchains;
- a devnet-only funded deployer/owner keypair;
- a reproducibly built program artifact and matching IDL;
- an executable adapter implementing the interface below; and
- `jq`, `bash`, and `shasum`.

## Configure

```bash
export SOLANA_URL=https://api.devnet.solana.com
export VAULT_PROGRAM_ID='<deployed base58 program id>'
export VAULT_IDL_PATH="$PWD/target/idl/vault.json"
export VAULT_ADAPTER="$PWD/test-support/vault-adapter"
export VAULT_DEMO_DIR="$PWD/.local/devnet-demo"
```

The checked-in `declare_id!` value is not proof of a devnet deployment. Verify
the configured address, executable account, binary, and upgrade authority.

## Adapter contract

The adapter maps these conceptual commands to the actual IDL:

```text
vault-adapter create-and-deposit \
  --rpc URL --program-id KEY --owner FILE --beneficiary KEY --asset sol \
  --amount N --vault-nonce N --inactivity-period N --grace-period N --json

vault-adapter inspect \
  --rpc URL --program-id KEY --vault KEY --json

vault-adapter start-activation \
  --rpc URL --program-id KEY --starter FILE --vault KEY --json

vault-adapter check-in \
  --rpc URL --program-id KEY --owner FILE --vault KEY --json

vault-adapter cancel-activation \
  --rpc URL --program-id KEY --owner FILE --vault KEY --json

vault-adapter claim \
  --rpc URL --program-id KEY --beneficiary FILE --vault KEY --json

vault-adapter close \
  --rpc URL --program-id KEY --owner FILE --vault KEY --json

vault-adapter balance --rpc URL --address KEY --json
```

Token variants must also accept the mint, token program, source/destination,
custody, and custody-authority accounts required by the IDL.

`create-and-deposit` is an adapter operation, not a program instruction. For
SOL it must build one user transaction containing exactly `create_vault` followed
by `deposit`; for tokens, `create_token_vault` followed by `deposit_token`. Its
JSON must report both instruction names and the single confirmed signature.
Never emulate atomic setup with two transactions.

Mutation output must include the signature and resulting canonical state. Read
output must include vault address, persisted status, owner, beneficiary, asset,
custody, `last_check_in`, both periods, optional activation/claim times, and a
separately labelled derived `activation_eligible` and `claimable` view. A nonzero
exit means failure. The adapter must use RPC account/Clock data for derived views,
not the workstation clock.

## Build, verify, and deploy

1. Record exact CLI/compiler versions and lockfile revisions.
2. Run unit tests, documentation consistency checks, and adapter-backed local
   validator tests for every ID in `test-support/lifecycle-cases.tsv`.
3. Build twice in clean environments and compare hashes when the toolchain
   supports reproducible builds.
4. Confirm the intended program address and upgrade authority.
5. Point Solana CLI at devnet and record the genesis hash.
6. Deploy with the project-native command. Verify the executable program account
   and save the deployment signature, program-data address, binary hash, and
   upgrade authority.

```bash
cargo test --workspace
cargo check --workspace --features vault/idl-build
bash scripts/check-integration-artifacts.sh
solana config set --url "$SOLANA_URL"
solana genesis-hash
solana program show "$VAULT_PROGRAM_ID"
shasum -a 256 path/to/vault.so
```

Store non-secret evidence under `$VAULT_DEMO_DIR/deployment.json`: cluster URL,
genesis hash, program/program-data addresses, deploy signature, binary and IDL
hashes, tool versions, UTC time, and upgrade authority.

## Seed an SOL lifecycle

`scripts/seed-devnet-demo.sh` creates devnet-only owner, beneficiary, and
unrelated starter keypairs, then calls the adapter's `create-and-deposit`
operation with the minimum demo schedule by default.

```bash
scripts/seed-devnet-demo.sh
```

The script refuses non-devnet URLs, missing configuration, and any request to
enable Confidential Transfers. It verifies that the adapter reports the two
separate instructions in one signature. Keypairs remain in the git-ignored
`.local/` directory.

## Rehearse the canonical lifecycle

Use RPC-confirmed state before and after each mutation. Record transaction logs,
balances, and signatures; expected failures must leave state/custody unchanged
apart from the fee payer's network fee.

1. Inspect the newly created vault. Require persisted `Active`, no activation
   time, the intended beneficiary and custody, and the funded amount.
2. Before `last_check_in + inactivity_period`, have the unrelated starter call
   `start-activation`; require `InactivityPeriodNotElapsed`.
3. At or after the boundary, repeat with that starter. Require `Grace` and an
   on-chain `activation_started_at` from the confirmed transition.
4. Have the beneficiary claim before
   `activation_started_at + grace_period`; require `GracePeriodNotElapsed`.
5. Have the owner call `cancel-activation`. Require `Active`, a new
   `last_check_in`, and cleared activation time.
6. Repeat inactivity and permissionless activation. After grace, prove an
   unrelated signer cannot claim, then have the beneficiary claim.
7. Require persisted `Claimed`, the entire spendable custody balance delivered
   to the beneficiary, and no second value-moving claim.
8. Have the owner close the empty post-claim accounts and verify only rent is
   returned.

Separately rehearse the recovery race on a fresh vault: after it is derived
`Claimable` but before claim, owner `check-in` must return it to `Active`; on
another fresh vault, owner `close` must recover the entire spendable balance.

Repeat the core path for SPL Token and a conventional Token-2022 mint. Validate
the token program and mint bindings, beneficiary-owned destination, whole token
amount, post-claim empty custody, and closure rent. Do not use Confidential
Transfer or extension-dependent mints as Vault V0 evidence.

If an expected rejection succeeds, a signer/destination can be substituted, a
client timestamp affects authorization, setup uses two transactions, or less
than the entire spendable balance moves, stop and treat it as a release blocker.

## Reset

Preserve non-secret evidence, then use a new explicitly named demo directory.
Devnet accounts cannot be reset in place. Never adapt this procedure to mainnet
without a separately reviewed operational plan.
