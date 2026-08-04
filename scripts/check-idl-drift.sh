#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

canonical="packages/sdk/idl/vault.json"
generated="$(mktemp "${TMPDIR:-/tmp}/vault-idl.XXXXXX")"
trap 'rm -f "$generated"' EXIT

[[ -s "$canonical" ]] || {
  printf 'IDL setup error: canonical IDL is missing: %s\n' "$canonical" >&2
  exit 2
}
command -v anchor >/dev/null 2>&1 || {
  printf 'IDL setup error: Anchor CLI 0.32.1 is required (see docs/quality-gates.md)\n' >&2
  exit 2
}

actual_version="$(anchor --version)"
[[ "$actual_version" == *"0.32.1"* ]] || {
  printf 'IDL setup error: expected Anchor CLI 0.32.1, got %s\n' "$actual_version" >&2
  exit 2
}

anchor idl build > "$generated"

[[ -s "$generated" ]] || {
  printf 'IDL generation error: Anchor did not create %s\n' "$generated" >&2
  exit 1
}

python3 - "$canonical" "$generated" <<'PY'
import json
import sys
from pathlib import Path

expected_path, actual_path = map(Path, sys.argv[1:])
with expected_path.open(encoding="utf-8") as handle:
    expected = json.load(handle)
with actual_path.open(encoding="utf-8") as handle:
    actual = json.load(handle)

for document in (expected, actual):
    document.setdefault("constants", [])

if expected != actual:
    print(
        "IDL drift detected: regenerate packages/sdk/idl/vault.json with Anchor CLI 0.32.1",
        file=sys.stderr,
    )
    raise SystemExit(1)
print(f"generated IDL matches {expected_path}")
PY

npm run generate -w @vault/sdk
if ! git diff --quiet -- \
  packages/sdk/idl/vault.json \
  packages/sdk/src/generated/idl.ts \
  packages/sdk/src/generated/vault.ts; then
  printf 'generated SDK IDL drift detected: run npm run generate -w @vault/sdk and commit the results\n' >&2
  exit 1
fi
