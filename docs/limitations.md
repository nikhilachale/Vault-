# V0 limitations and non-claims

The repository currently provides an integration contract and support tooling,
not evidence of a deployed vault program.

## Known limitations

- Program address, PDA seeds, account sizes, fees, rent behavior, and final IDL
  names remain implementation inputs.
- The balance policy for unsolicited lamports must be selected by the program
  implementation.
- Solana cluster time is approximate and slot-driven. A deadline is not a
  real-time scheduler; release still needs a submitted transaction.
- Permissionless triggering improves availability but does not guarantee it.
  Congestion, RPC failure, depleted fee payers, or program bugs can delay release.
- V0 has no cancellation, recipient rotation, partial withdrawal, recurring
  deposits, batching, keeper service, or upgrade-governance policy.
- Public SOL transfers reveal accounts and values. UI masking is not privacy.
- Transaction fees and rent can make tiny deposits uneconomic.
- Devnet is resettable and valueless. Its behavior is useful for integration
  testing, not a production security claim.
- Model tests validate intended state-machine behavior; only adapter-backed
  validator/devnet tests can validate the deployed bytecode.

## Security non-claims

These artifacts are not an audit, formal verification, mainnet readiness review,
or guarantee of fund safety. Before holding real value, the implementation needs
source review, deterministic builds, program-upgrade authority disclosure,
validator-backed adversarial tests, dependency review, and an independent audit.

## Confidential Transfers non-claim

No result is asserted yet about a vault PDA releasing Token-2022 confidential
balances without owner encryption secrets. The decisive experiment and pass/fail
criteria are documented separately. Until it passes on a pinned toolchain and
the transaction is inspected, the feature remains off and absent from the V0
product promise.
