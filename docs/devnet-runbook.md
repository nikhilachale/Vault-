# Devnet deployment and demo runbook

This runbook is deliberately fail-closed. Replace placeholders only after the
program and its CLI/adapter exist.

## Prerequisites

- Solana CLI and the project's build/deploy toolchain
- a devnet-only funded deployer keypair
- a built program artifact and IDL
- an executable adapter implementing the commands described below
- `jq`, `bash`, and `shasum`

Never use a mainnet keypair. Do not commit seed phrases or keypair JSON files.

## Configure

```bash
export SOLANA_URL=https://api.devnet.solana.com
export VAULT_PROGRAM_ID='<base58 program id>'
export VAULT_IDL_PATH="$PWD/target/idl/vault.json"
export VAULT_ADAPTER="$PWD/test-support/vault-adapter"
export VAULT_DEMO_DIR="$PWD/.local/devnet-demo"
```

The adapter interface is:

```text
vault-adapter create --rpc URL --program-id KEY --payer FILE --recipient KEY \
  --amount-lamports N --unlock-at UNIX --json
vault-adapter release --rpc URL --program-id KEY --caller FILE --vault KEY --json
vault-adapter inspect --rpc URL --program-id KEY --vault KEY --json
vault-adapter balance --rpc URL --address KEY --json
```

JSON output must include transaction signatures for mutations and canonical
addresses/state for reads. Nonzero exit status means failure.

## Build, verify, and deploy

1. Pin and record CLI/compiler versions.
2. Run unit and local-validator lifecycle tests, including every scenario in
   `test-support/lifecycle-cases.tsv`.
3. Build twice in clean environments and compare program hashes where the
   project supports deterministic builds.
4. Confirm the upgrade authority and intended program ID.
5. Point the Solana CLI at devnet and verify the genesis hash before deployment.
6. Deploy with the project-native command, then verify the executable program
   account and save the transaction signature and binary hash.

Example inspection commands (not a deployment claim):

```bash
solana config set --url "$SOLANA_URL"
solana genesis-hash
solana program show "$VAULT_PROGRAM_ID"
shasum -a 256 path/to/vault.so
```

Record all evidence in `$VAULT_DEMO_DIR/deployment.json`; include cluster URL,
genesis hash, program ID, deploy signature, binary hash, tool versions, UTC time,
and upgrade authority.

## Seed the demo

Run `scripts/seed-devnet-demo.sh`. It creates isolated devnet-only payer,
recipient, and third-party caller keypairs if absent; requests airdrops when
needed; creates one short-duration vault; and writes a non-secret manifest.

```bash
scripts/seed-devnet-demo.sh
```

The script will refuse to run on a URL that does not contain `devnet`, when
configuration is incomplete, or when the privacy feature flag is enabled.
Keypairs remain under the git-ignored `.local/` directory.

## Rehearse

1. Inspect the vault and recipient balance.
2. Attempt early release with the third-party caller; require failure.
3. Wait until the printed on-chain deadline has passed.
4. Release with that same non-owner caller; require success.
5. Verify the recipient delta and released/closed state.
6. Replay the release; require failure and no recipient balance change.
7. Save signatures and explorer links, but verify through RPC rather than relying
   on explorer presentation.

If any expected failure succeeds, stop the demo and treat it as a release blocker.

## Reset

Create a new seed directory or remove only the explicitly identified
`$VAULT_DEMO_DIR` after preserving non-secret evidence. Devnet accounts cannot be
reset in place. Never reuse this procedure for mainnet.
