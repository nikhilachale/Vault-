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
command -v cargo >/dev/null 2>&1 || {
  printf 'IDL setup error: Cargo with Rust 1.89.0 is required (see docs/quality-gates.md)\n' >&2
  exit 2
}
command -v rustc >/dev/null 2>&1 || {
  printf 'IDL setup error: rustc 1.89.0 is required (see docs/quality-gates.md)\n' >&2
  exit 2
}
command -v node >/dev/null 2>&1 || {
  printf 'IDL setup error: Node 22.23.1 is required (see docs/quality-gates.md)\n' >&2
  exit 2
}

rust_version="$(rustc --version)"
[[ "$rust_version" == *"1.89.0"* ]] || {
  printf 'IDL setup error: expected Rust 1.89.0, got %s\n' "$rust_version" >&2
  exit 2
}
node_version="$(node --version)"
[[ "$node_version" == "v22.23.1" ]] || {
  printf 'IDL setup error: expected Node v22.23.1, got %s\n' "$node_version" >&2
  exit 2
}

cargo test -p vault --lib --features idl-build --locked -- --show-output \
  | node packages/sdk/scripts/capture-anchor-idl.mjs "$generated"

[[ -s "$generated" ]] || {
  printf 'IDL generation error: Anchor idl-build did not create %s\n' "$generated" >&2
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

if expected != actual:
    print(
        "IDL drift detected: regenerate packages/sdk/idl/vault.json with Anchor crates 0.32.1",
        file=sys.stderr,
    )
    raise SystemExit(1)
print(f"generated IDL matches {expected_path}")
PY

node packages/sdk/scripts/generate-client.mjs "$generated"
if ! git diff --quiet -- \
  packages/sdk/idl/vault.json \
  packages/sdk/src/generated/idl.ts \
  packages/sdk/src/generated/vault.ts; then
  printf 'generated SDK IDL drift detected: run npm run generate -w @vault/sdk and commit the results\n' >&2
  exit 1
fi
