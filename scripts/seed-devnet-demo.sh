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

payer="$demo_dir/payer.json"
recipient="$demo_dir/recipient.json"
caller="$demo_dir/caller.json"
ensure_keypair "$payer"
ensure_keypair "$recipient"
ensure_keypair "$caller"

payer_pubkey="$(solana-keygen pubkey "$payer")"
recipient_pubkey="$(solana-keygen pubkey "$recipient")"
caller_pubkey="$(solana-keygen pubkey "$caller")"

balance="$(solana balance --url "$SOLANA_URL" "$payer_pubkey" --lamports | tr -cd '0-9')"
if (( balance < 200000000 )); then
  solana airdrop 1 "$payer_pubkey" --url "$SOLANA_URL" >/dev/null || die "airdrop failed; fund devnet payer manually"
fi

unlock_at="$(( $(date +%s) + ${VAULT_DEMO_DELAY_SECONDS:-120} ))"
create_json="$($VAULT_ADAPTER create --rpc "$SOLANA_URL" --program-id "$VAULT_PROGRAM_ID" \
  --payer "$payer" --recipient "$recipient_pubkey" --amount-lamports "${VAULT_DEMO_LAMPORTS:-10000000}" \
  --unlock-at "$unlock_at" --json)"
vault="$(jq -er '.vault' <<<"$create_json")"
signature="$(jq -er '.signature' <<<"$create_json")"

jq -n \
  --arg cluster "$SOLANA_URL" --arg program_id "$VAULT_PROGRAM_ID" \
  --arg vault "$vault" --arg depositor "$payer_pubkey" \
  --arg recipient "$recipient_pubkey" --arg caller "$caller_pubkey" \
  --arg create_signature "$signature" --argjson unlock_at "$unlock_at" \
  '{cluster:$cluster,program_id:$program_id,vault:$vault,depositor:$depositor,recipient:$recipient,caller:$caller,unlock_at:$unlock_at,create_signature:$create_signature}' \
  > "$demo_dir/manifest.json"

printf 'Seeded devnet vault %s\nManifest: %s\nUnlock Unix time: %s\n' "$vault" "$demo_dir/manifest.json" "$unlock_at"
printf 'Caller keypair (devnet only): %s\n' "$caller"
