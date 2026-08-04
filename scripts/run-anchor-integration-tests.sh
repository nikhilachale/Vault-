#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

has_root_script="$({ python3 - <<'PY'
import json
from pathlib import Path

scripts = json.loads(Path("package.json").read_text(encoding="utf-8")).get("scripts", {})
print("true" if "test:anchor" in scripts else "false")
PY
} 2>/dev/null)"

has_anchor_test_files=false
if find tests -type f \( -name '*.ts' -o -name '*.js' -o -name '*.rs' \) -print -quit 2>/dev/null | grep -q .; then
  has_anchor_test_files=true
fi

has_rust_sbf_tests=false
if find programs -path '*/tests/*.rs' -type f -print -quit 2>/dev/null | grep -q .; then
  has_rust_sbf_tests=true
fi

mode=unavailable
if [[ "$has_root_script" == true || "$has_anchor_test_files" == true ]]; then
  mode=anchor
elif [[ "$has_rust_sbf_tests" == true ]]; then
  mode=rust-sbf
fi

if [[ "${1:-}" == "--probe" ]]; then
  if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
    printf 'mode=%s\n' "$mode" >> "$GITHUB_OUTPUT"
    if [[ "$mode" == unavailable ]]; then
      printf 'supported=false\n' >> "$GITHUB_OUTPUT"
    else
      printf 'supported=true\n' >> "$GITHUB_OUTPUT"
    fi
  fi
  if [[ "$mode" == rust-sbf ]]; then
    printf 'SBF-backed Rust ProgramTest integration suite detected\n'
  elif [[ "$mode" == anchor ]]; then
    printf 'Anchor/local-validator integration suite detected\n'
  else
    printf 'Validator-backed integration suite is not configured; this is not release evidence. See docs/quality-gates.md.\n'
  fi
  exit 0
fi

if [[ "$mode" == unavailable ]]; then
  printf 'Validator-backed integration suite is not configured; this is not release evidence. See docs/quality-gates.md.\n' >&2
  exit 2
fi

if [[ "$mode" == rust-sbf ]]; then
  command -v solana >/dev/null 2>&1 || {
    printf 'integration setup error: Solana CLI 2.3.0 is required\n' >&2
    exit 2
  }
  command -v cargo-build-sbf >/dev/null 2>&1 || {
    printf 'integration setup error: Solana CLI 2.3.0 with cargo-build-sbf is required\n' >&2
    exit 2
  }
  solana_version="$(solana --version)"
  [[ "$solana_version" == *"2.3.0"* ]] || {
    printf 'integration setup error: expected Solana CLI 2.3.0, got %s\n' "$solana_version" >&2
    exit 2
  }

  found_manifest=false
  for manifest in programs/*/Cargo.toml; do
    program_dir="${manifest%/Cargo.toml}"
    if find "$program_dir/tests" -type f -name '*.rs' -print -quit 2>/dev/null | grep -q .; then
      found_manifest=true
      cargo build-sbf --manifest-path "$manifest" -- --locked
      for test_file in "$program_dir"/tests/*.rs; do
        [[ -f "$test_file" ]] || continue
        test_target="$(basename "$test_file" .rs)"
        cargo test --manifest-path "$manifest" --test "$test_target" --locked
      done
    fi
  done
  if [[ "$found_manifest" != true ]]; then
    printf 'integration setup error: no program manifest matched the detected Rust tests\n' >&2
    exit 2
  fi
  exit 0
fi

command -v anchor >/dev/null 2>&1 || {
  printf 'integration setup error: Anchor CLI 0.32.1 is required\n' >&2
  exit 2
}
command -v solana-test-validator >/dev/null 2>&1 || {
  printf 'integration setup error: Solana CLI 2.3.0 with solana-test-validator is required\n' >&2
  exit 2
}
anchor_version="$(anchor --version)"
[[ "$anchor_version" == *"0.32.1"* ]] || {
  printf 'integration setup error: expected Anchor CLI 0.32.1, got %s\n' "$anchor_version" >&2
  exit 2
}
solana_version="$(solana --version)"
[[ "$solana_version" == *"2.3.0"* ]] || {
  printf 'integration setup error: expected Solana CLI 2.3.0, got %s\n' "$solana_version" >&2
  exit 2
}

if [[ "$has_root_script" == true ]]; then
  npm run test:anchor
else
  anchor test
fi
