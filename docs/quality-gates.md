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
| Rust unit tests | `cargo test --workspace --lib --locked` | A Rust unit/invariant test failed. |
| Validator-backed program integration | `npm run quality:integration` | An SBF build or validator-backed lifecycle/security scenario failed. |
| SDK | `npm run test -w @vault/sdk`, typecheck, and build | SDK behavior, types, or package output regressed. |
| Web | SDK build, then web tests, typecheck, and production build | Application behavior or its production SDK consumer regressed. |
| Docs/lifecycle | `npm run quality` | Program metadata, canonical lifecycle contract, docs, fixtures, or safe demo checks disagree. |
| Generated IDL | `npm run quality:idl` | The SDK's canonical JSON or generated TypeScript differs from Anchor's interface. |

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

`programs/vault/tests/phase2_validator.rs` executes the compiled
`target/deploy/vault.so` through `solana-program-test`. The integration job
builds that artifact with Solana 2.3.0's `cargo-build-sbf`, then runs every Rust
integration target. These SBF-backed tests are hard release evidence; build or
test failures fail CI.

`scripts/run-anchor-integration-tests.sh --probe` also recognizes a root
`test:anchor` script or an Anchor adapter under `tests/`. That mode installs
Anchor 0.32.1, Solana 2.3.0, and the pinned Node dependencies before running the
suite. If neither mode exists, the job records the gap explicitly. A green
capability result in that unavailable state is **not validator-backed release
evidence** and must not be represented as an integration-test pass. Missing
tools, validator startup failures, skipped or missing lifecycle scenario IDs,
and test failures are hard failures.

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
- Anchor crates 0.32.1 from the locked Rust workspace for IDL generation
- Solana CLI 2.3.0 with `cargo-build-sbf` for the current SBF-backed tests

Run `npm run quality:idl` to generate the interface from Anchor's `idl-build`
markers and compare the SDK JSON and TypeScript artifacts. To intentionally
refresh them, pipe the pinned library test output through
`packages/sdk/scripts/capture-anchor-idl.mjs` as the quality script does, then
run `npm run generate -w @vault/sdk`. Do not substitute output produced by a
different Anchor crate version.
