#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

python3 test-support/lifecycle_model.py
bash -n scripts/seed-devnet-demo.sh

required=(
  docs/architecture.md
  docs/limitations.md
  docs/devnet-runbook.md
  docs/three-minute-demo.md
  docs/confidential-transfers-devnet-experiment.md
  test-support/lifecycle-cases.tsv
)
for path in "${required[@]}"; do
  [[ -s "$path" ]] || { printf 'missing or empty: %s\n' "$path" >&2; exit 1; }
done

expected_cases=21
actual_cases="$(( $(wc -l < test-support/lifecycle-cases.tsv) - 1 ))"
[[ "$actual_cases" -eq "$expected_cases" ]] || {
  printf 'expected %s lifecycle cases, found %s\n' "$expected_cases" "$actual_cases" >&2
  exit 1
}

if rg -n '(mainnet-beta|VAULT_ENABLE_CONFIDENTIAL_TRANSFERS=1)' scripts/seed-devnet-demo.sh; then
  printf 'unsafe demo configuration found\n' >&2
  exit 1
fi

printf 'integration artifacts validated (%s lifecycle cases)\n' "$actual_cases"
