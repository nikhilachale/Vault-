# Vault V0 lifecycle test support

`lifecycle-cases.tsv` is the implementation-neutral acceptance inventory for the
canonical Vault V0 contract. `lifecycle_model.py` is a dependency-free executable
state-machine oracle for its core transitions.

```bash
python3 test-support/lifecycle_model.py
```

The model distinguishes persisted `Active`, `Grace`, and `Claimed` from derived
activation eligibility and `Claimable`. It uses `Closed` as a terminal model
outcome after the program account is closed; an indexed `Cancelled` history
label comes from the close event rather than account state. It also exercises
owner recovery versus beneficiary claim ordering and whole-balance movement.

The oracle cannot validate PDA derivation, Anchor account constraints, token CPI
wiring, rent, real concurrency, transaction atomicity, or deployed bytecode. An
IDL-aware program adapter must cover every TSV row on a local validator, then
repeat the canonical SOL, SPL Token, and conventional Token-2022 paths on devnet.

## Adapter result contract

Emit one JSON object per scenario with `id`, `status` (`pass`, `fail`, or `skip`),
cluster, program ID, transaction signatures, pre/post state, pre/post custody and
destination balances, and an optional diagnostic. A skip needs a reason and is
never evidence of release readiness. CI must fail on unexpected results,
duplicate IDs, or missing scenario IDs.

For negative cases, assert program error, persisted vault state, activation and
claim timestamps, custody balance, and beneficiary balance. Ignore only the
submitting fee payer's expected network fee. For competing transactions, use
distinct recent blockhashes and require that the first confirmed valid mutation
determines the outcome with exactly one value-moving success.

Atomic setup scenarios must inspect a single transaction containing two program
instructions: create followed by matching deposit. Derived-state assertions must
use the on-chain Clock observed for the test, never a workstation timestamp.
