#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

python3 test-support/lifecycle_model.py
bash -n scripts/seed-devnet-demo.sh

required=(
  README.md
  docs/architecture.md
  docs/limitations.md
  docs/devnet-runbook.md
  docs/three-minute-demo.md
  docs/confidential-transfers-devnet-experiment.md
  test-support/README.md
  test-support/lifecycle-cases.tsv
)
for path in "${required[@]}"; do
  [[ -s "$path" ]] || { printf 'missing or empty: %s\n' "$path" >&2; exit 1; }
done

expected_cases=64
actual_cases="$(( $(wc -l < test-support/lifecycle-cases.tsv) - 1 ))"
[[ "$actual_cases" -eq "$expected_cases" ]] || {
  printf 'expected %s lifecycle cases, found %s\n' "$expected_cases" "$actual_cases" >&2
  exit 1
}

expected_header=$'id\tinstruction_or_phase\texpected\tassertion'
actual_header="$(head -n 1 test-support/lifecycle-cases.tsv)"
[[ "$actual_header" == "$expected_header" ]] || {
  printf 'unexpected lifecycle TSV header: %s\n' "$actual_header" >&2
  exit 1
}

duplicate_ids="$(tail -n +2 test-support/lifecycle-cases.tsv | cut -f1 | sort | uniq -d)"
[[ -z "$duplicate_ids" ]] || {
  printf 'duplicate lifecycle IDs:\n%s\n' "$duplicate_ids" >&2
  exit 1
}

instructions=(
  create_vault create_token_vault deposit deposit_token check_in
  start_activation cancel_activation update_beneficiary update_schedule
  claim claim_token close_vault close_token_vault close_claimed_vault
  close_claimed_token_vault
)
for instruction in "${instructions[@]}"; do
  grep -Fq "\`$instruction" docs/architecture.md || {
    printf 'instruction missing from architecture table: %s\n' "$instruction" >&2
    exit 1
  }
done

if grep -REni '(deadline|unlock_at|time-locked|depositor|recipient|Transparent V0A|Still Here)' \
  README.md docs test-support scripts/seed-devnet-demo.sh; then
  printf 'obsolete contract language found\n' >&2
  exit 1
fi

if grep -En '(mainnet-beta|VAULT_ENABLE_CONFIDENTIAL_TRANSFERS=1)' scripts/seed-devnet-demo.sh; then
  printf 'unsafe demo configuration found\n' >&2
  exit 1
fi

printf 'integration artifacts validated (%s lifecycle cases)\n' "$actual_cases"
