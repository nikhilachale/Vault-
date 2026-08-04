# CI and release quality gates

CI uses the pinned versions in `rust-toolchain.toml`, `.nvmrc`, and
`Anchor.toml`. The required hosted runner is Ubuntu with Python 3.12. Anchor
0.32.1 is paired with Solana 2.3.0, the version recommended for that Anchor
release.

## Required checks

| Check | Command | Failure meaning |
| --- | --- | --- |
| Rust formatting | `cargo fmt --all -- --check` | Source is not rustfmt-clean. |
| Rust lint | `cargo clippy --workspace --all-targets --locked -- -D warnings` | Program or test code has a denied Clippy warning. |
| Rust unit tests | `cargo test --workspace --locked` | A Rust unit/invariant test failed. |
| SDK | `npm run test -w @vault/sdk`, typecheck, and build | SDK behavior, types, or package output regressed. |
| Web | SDK build, then web typecheck and production build | The application does not compile as a production consumer. |
| Docs/lifecycle | `npm run quality` | Program metadata, canonical lifecycle contract, docs, fixtures, or safe demo checks disagree. |
| Generated IDL | `npm run quality:idl` | The committed `idl/vault.json` differs from Anchor's generated interface. |

The program manifest carries Anchor's standard `custom-heap`, `custom-panic`,
`anchor-debug`, and Solana target cfg declarations so macro-generated code is
linted without false unknown-cfg failures. `too_many_arguments` is the sole
Clippy exemption because the internal token CPI helper mirrors Anchor's fixed
account set; all other warnings remain denied.

An exit status of `1` is a product or repository failure. Quality scripts use
exit status `2` for a missing or incorrect local toolchain. CI installs pinned
tools, so status `2` in CI is still a hard environment/setup failure and must
not be waived as a product pass.

## Validator-backed integration status

The common V0 baseline does not yet contain an Anchor/local-validator adapter
or a `tests/` suite. `scripts/run-anchor-integration-tests.sh --probe` reports
that gap explicitly in CI. A green capability result only confirms that the gap
was detected; it is **not validator-backed release evidence** and must not be
represented as an integration-test pass.

Once a suite is added, expose it as the root `test:anchor` script (preferred) or
commit it under `tests/`. The CI capability job then installs Anchor 0.32.1 and
Solana 2.3.0 and runs it. Missing tools, validator startup failures, skipped or
missing lifecycle scenario IDs, and test failures are hard failures. Every row
in `test-support/lifecycle-cases.tsv` must eventually have adapter-backed local
validator evidence before a release claim.

The inherited fixed-deadline Python model predates the canonical inactivity →
permissionless activation → grace → beneficiary-only claim lifecycle. CI does
not execute that model as release evidence. The contract-alignment stream must
replace or realign it before the final full-matrix rebase; the canonical
cross-file assertions in this branch live in `quality/v0-lifecycle.json`.

## Local prerequisites

- Rust 1.89.0 with `rustfmt` and `clippy`
- Node 22.23.1 and npm (`npm ci` must be used)
- Python 3.12 for the hosted docs/lifecycle job (the scripts also support the
  repository's current Python 3.9 baseline)
- Anchor CLI 0.32.1 for IDL generation
- Solana CLI 2.3.0 when validator-backed tests are present

Install the Anchor/Solana pair using the official versioned instructions, then
run `anchor idl build > /tmp/vault.json`, inspect it, and replace
`idl/vault.json`. Do not substitute an IDL produced by a different Anchor
version.
