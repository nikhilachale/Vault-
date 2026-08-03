# Lifecycle test support

`lifecycle-cases.tsv` is the implementation-neutral acceptance inventory.
`lifecycle_model.py` is an executable, dependency-free state-machine oracle.
Run it with:

```bash
python3 test-support/lifecycle_model.py
```

The model intentionally cannot validate PDAs, account ownership, CPI wiring,
rent, real concurrency, transaction atomicity, or deployed bytecode. The program
test adapter must cover every TSV row on a local validator, then repeat the core
create/early-release/third-party-release/replay flow on devnet.

## Adapter result contract

Emit one JSON object per scenario with `id`, `status` (`pass`, `fail`, or `skip`),
cluster, program ID, transaction signatures, and an optional diagnostic. A skip
requires a reason and is never release evidence. CI should fail on unexpected
results or missing scenario IDs.

For negative cases, assert the program error, vault state, vault balance, and
recipient balance. Ignore only the submitting caller's expected network fee.
For competing transactions, use distinct blockhashes/callers and require exactly
one value-moving success.
