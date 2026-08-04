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

has_test_files=false
if find tests -type f \( -name '*.ts' -o -name '*.js' -o -name '*.rs' \) -print -quit 2>/dev/null | grep -q .; then
  has_test_files=true
fi

supported=false
if [[ "$has_root_script" == true || "$has_test_files" == true ]]; then
  supported=true
fi

if [[ "${1:-}" == "--probe" ]]; then
  if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
    printf 'supported=%s\n' "$supported" >> "$GITHUB_OUTPUT"
  fi
  if [[ "$supported" == true ]]; then
    printf 'Anchor/local-validator integration suite detected\n'
  else
    printf 'Anchor/local-validator integration suite is not configured; this is not release evidence. See docs/quality-gates.md.\n'
  fi
  exit 0
fi

if [[ "$supported" != true ]]; then
  printf 'Anchor/local-validator integration suite is not configured; this is not release evidence. See docs/quality-gates.md.\n' >&2
  exit 2
fi

command -v anchor >/dev/null 2>&1 || {
  printf 'integration setup error: Anchor CLI 0.32.1 is required\n' >&2
  exit 2
}
command -v solana-test-validator >/dev/null 2>&1 || {
  printf 'integration setup error: Solana CLI 2.3.0 with solana-test-validator is required\n' >&2
  exit 2
}

if [[ "$has_root_script" == true ]]; then
  npm run test:anchor
else
  anchor test
fi
