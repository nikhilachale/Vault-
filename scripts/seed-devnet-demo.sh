#!/usr/bin/env bash
set -euo pipefail

die() { printf 'error: %s\n' "$*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || die "missing command: $1"; }
need_env() { [[ -n "${!1:-}" ]] || die "set $1"; }

need solana
need jq
need date
need_env SOLANA_URL
need_env VAULT_PROGRAM_ID
need_env VAULT_IDL_PATH
need_env VAULT_ADAPTER

[[ "$SOLANA_URL" == *devnet* ]] || die "SOLANA_URL must explicitly identify devnet"
[[ "${VAULT_ENABLE_CONFIDENTIAL_TRANSFERS:-0}" == 0 ]] || die "privacy experiment is not part of the V0 demo"
[[ -f "$VAULT_IDL_PATH" ]] || die "IDL not found: $VAULT_IDL_PATH"
[[ -x "$VAULT_ADAPTER" ]] || die "adapter is not executable: $VAULT_ADAPTER"

demo_dir="${VAULT_DEMO_DIR:-$PWD/.local/devnet-demo}"
mkdir -p "$demo_dir"
chmod 700 "$demo_dir"

ensure_keypair() {
  local path="$1"
  [[ -f "$path" ]] || solana-keygen new --no-bip39-passphrase --silent --outfile "$path"
  chmod 600 "$path"
}

owner="$demo_dir/owner.json"
beneficiary="$demo_dir/beneficiary.json"
starter="$demo_dir/starter.json"
ensure_keypair "$owner"
ensure_keypair "$beneficiary"
ensure_keypair "$starter"

owner_pubkey="$(solana-keygen pubkey "$owner")"
beneficiary_pubkey="$(solana-keygen pubkey "$beneficiary")"
starter_pubkey="$(solana-keygen pubkey "$starter")"

balance="$(solana balance --url "$SOLANA_URL" "$owner_pubkey" --lamports | tr -cd '0-9')"
if (( balance < 200000000 )); then
  solana airdrop 1 "$owner_pubkey" --url "$SOLANA_URL" >/dev/null || die "airdrop failed; fund devnet owner manually"
fi

inactivity_period="${VAULT_DEMO_INACTIVITY_SECONDS:-120}"
grace_period="${VAULT_DEMO_GRACE_SECONDS:-60}"
vault_nonce="${VAULT_DEMO_NONCE:-$(date +%s)}"
setup_json="$($VAULT_ADAPTER create-and-deposit --rpc "$SOLANA_URL" --program-id "$VAULT_PROGRAM_ID" \
  --owner "$owner" --beneficiary "$beneficiary_pubkey" --asset sol \
  --amount "${VAULT_DEMO_LAMPORTS:-10000000}" --vault-nonce "$vault_nonce" \
  --inactivity-period "$inactivity_period" --grace-period "$grace_period" --json)"
jq -e '.instruction_names == ["create_vault", "deposit"]' <<<"$setup_json" >/dev/null || \
  die "adapter did not report create_vault and deposit in one transaction"
vault="$(jq -er '.vault' <<<"$setup_json")"
signature="$(jq -er '.signature' <<<"$setup_json")"
last_check_in="$(jq -er '.last_check_in' <<<"$setup_json")"
activation_eligible_at="$(( last_check_in + inactivity_period ))"

jq -n \
  --arg cluster "$SOLANA_URL" --arg program_id "$VAULT_PROGRAM_ID" \
  --arg vault "$vault" --arg owner "$owner_pubkey" \
  --arg beneficiary "$beneficiary_pubkey" --arg starter "$starter_pubkey" \
  --arg setup_signature "$signature" --argjson last_check_in "$last_check_in" \
  --argjson inactivity_period "$inactivity_period" --argjson grace_period "$grace_period" \
  --argjson activation_eligible_at "$activation_eligible_at" \
  '{cluster:$cluster,program_id:$program_id,vault:$vault,owner:$owner,beneficiary:$beneficiary,starter:$starter,last_check_in:$last_check_in,inactivity_period:$inactivity_period,grace_period:$grace_period,activation_eligible_at:$activation_eligible_at,setup_signature:$setup_signature,instruction_names:["create_vault","deposit"]}' \
  > "$demo_dir/manifest.json"

printf 'Seeded Vault V0 devnet vault %s\nManifest: %s\nActivation eligible at Unix time: %s\n' "$vault" "$demo_dir/manifest.json" "$activation_eligible_at"
printf 'Unrelated starter keypair (devnet only): %s\n' "$starter"
