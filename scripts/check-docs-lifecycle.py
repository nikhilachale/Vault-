#!/usr/bin/env python3
"""Check cross-file lifecycle metadata without pretending to test bytecode."""

from __future__ import annotations

import csv
import json
import re
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def fail(message: str) -> None:
    print(f"quality error: {message}", file=sys.stderr)
    raise SystemExit(1)


def read(relative: str) -> str:
    path = ROOT / relative
    if not path.is_file() or path.stat().st_size == 0:
        fail(f"required file is missing or empty: {relative}")
    return path.read_text(encoding="utf-8")


program = read("programs/vault/src/lib.rs")
anchor_config = read("Anchor.toml")
program_manifest = read("programs/vault/Cargo.toml")
readme = read("README.md")
contract = json.loads(read("quality/v0-lifecycle.json"))

program_id_match = re.search(r'declare_id!\("([^"]+)"\)', program)
config_id_match = re.search(r'^vault\s*=\s*"([^"]+)"', anchor_config, re.MULTILINE)
if not program_id_match or not config_id_match:
    fail("could not resolve the program ID from Rust and Anchor.toml")
if program_id_match.group(1) != config_id_match.group(1):
    fail("declare_id! and Anchor.toml use different program IDs")

anchor_version_match = re.search(
    r'^anchor_version\s*=\s*"([^"]+)"', anchor_config, re.MULTILINE
)
lang_version_match = re.search(
    r'^anchor-lang\s*=\s*"([^"]+)"', program_manifest, re.MULTILINE
)
spl_version_match = re.search(
    r'^anchor-spl\s*=\s*\{\s*version\s*=\s*"([^"]+)"',
    program_manifest,
    re.MULTILINE,
)
if not (anchor_version_match and lang_version_match and spl_version_match):
    fail("could not resolve all Anchor versions")
versions = {
    anchor_version_match.group(1),
    lang_version_match.group(1),
    spl_version_match.group(1),
}
if len(versions) != 1:
    fail(f"Anchor CLI and crate versions differ: {sorted(versions)}")

status_match = re.search(
    r'pub enum VaultStatus\s*\{(?P<body>.*?)\n\}', program, re.DOTALL
)
if not status_match:
    fail("could not parse VaultStatus")
statuses = re.findall(r'^\s*([A-Z][A-Za-z0-9_]*)\s*,', status_match.group("body"), re.MULTILINE)
if not statuses:
    fail("VaultStatus has no variants")
if statuses != contract["states"]:
    fail(
        "program lifecycle states differ from quality/v0-lifecycle.json: "
        f"program={statuses}, contract={contract['states']}"
    )
missing_statuses = [status for status in statuses if f"`{status}`" not in readme]
if missing_statuses:
    fail(f"README lifecycle omits status variants: {', '.join(missing_statuses)}")

canonical_sol_entries = ("create_vault", "deposit", "claim", "close_vault")
missing_entries = [name for name in canonical_sol_entries if f"`{name}`" not in readme]
if missing_entries:
    fail(f"README omits canonical SOL entry points: {', '.join(missing_entries)}")

program_module = program.split("#[program]", maxsplit=1)[-1].split("struct InitVault", maxsplit=1)[0]
missing_instructions = [
    name
    for name in contract["instructions"]
    if not re.search(rf"pub fn {re.escape(name)}\s*\(", program_module)
]
if missing_instructions:
    fail(f"canonical lifecycle instructions are missing: {', '.join(missing_instructions)}")

source_invariants = {
    "permissionless activation signer": "pub starter: Signer<'info>",
    "activation inactivity boundary": "now >= eligible_at",
    "owner-authorized reset": "pub struct OwnerVault<'info>",
    "beneficiary signer": "pub beneficiary: Signer<'info>",
    "stored beneficiary constraint": "has_one=beneficiary",
    "grace boundary": "now >= checked_add_i64(started, self.grace_period)?",
    "on-chain clock": "Clock::get()?.unix_timestamp",
    "checked schedule arithmetic": "checked_add_i64(inactivity, grace)?",
}
missing_invariants = [
    label for label, snippet in source_invariants.items() if snippet not in program
]
if missing_invariants:
    fail(f"canonical lifecycle invariants are missing: {', '.join(missing_invariants)}")

tsv_path = ROOT / "test-support/lifecycle-cases.tsv"
with tsv_path.open(encoding="utf-8", newline="") as handle:
    rows = list(csv.DictReader(handle, delimiter="\t"))
if not rows or list(rows[0]) != [
    "id",
    "instruction_or_phase",
    "expected",
    "assertion",
]:
    fail("lifecycle inventory header is invalid")
ids = [row["id"].strip() for row in rows]
if any(not scenario_id for scenario_id in ids) or len(ids) != len(set(ids)):
    fail("lifecycle inventory scenario IDs must be non-empty and unique")

required_docs = (
    "docs/architecture.md",
    "docs/limitations.md",
    "docs/devnet-runbook.md",
    "docs/three-minute-demo.md",
    "docs/confidential-transfers-devnet-experiment.md",
    "docs/quality-gates.md",
    "test-support/README.md",
)
for required_doc in required_docs:
    read(required_doc)

print(
    "docs/lifecycle metadata validated: "
    f"program={program_id_match.group(1)}, anchor={versions.pop()}, "
    f"statuses={len(statuses)}, inventory_rows={len(rows)}, "
    f"canonical_invariants={len(contract['invariants'])}"
)
