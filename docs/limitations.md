# Vault V0 limitations and non-claims

Vault V0 is an early, transparent custody program. Repository source and model
tests are not evidence that a particular binary is deployed, verified, audited,
immutable, or safe for production value.

## Lifecycle and availability

- Nothing happens automatically. After inactivity, a transaction signer must
  submit `start_activation`; after grace, the beneficiary must submit `claim`.
  There is no keeper or scheduler guarantee.
- Solana cluster time is approximate and slot-driven. Boundary checks use the
  on-chain `Clock`, so wall-clock passage does not guarantee immediate inclusion.
- Inactivity does not make a vault immediately claimable. Grace begins only when
  an activation transaction confirms.
- `Claimable` is derived from `Grace`, `activation_started_at`, and the on-chain
  clock. Indexers and UIs can be stale and are never authorization sources.
- The owner retains the ability to check in, cancel activation, or close and
  recover the vault until a beneficiary claim confirms. Competing owner and
  beneficiary transactions are ordered by the cluster; there is no off-chain
  reservation or fairness guarantee.
- Changing the beneficiary or schedule is allowed only while `Active` and resets
  inactivity. Depositing while `Grace` or derived `Claimable` is allowed but does
  not reset any timer.
- Claims and cancellations are whole-vault operations. There is no partial
  claim, partial owner recovery, multisignature policy, beneficiary succession,
  social recovery, or inheritance/legal-estate workflow.

## Assets and balances

- SOL, SPL Token, and conventional Token-2022 transfers are public. Account
  addresses, balances, transaction amounts, and timing are observable; UI
  masking is not privacy.
- Token-2022 program compatibility does not mean every extension is supported.
  Mints needing extra transfer accounts, hooks, proofs, or confidential balance
  handling are outside the contract.
- Confidential Transfers are explicitly out of scope. No Vault V0 claim should
  imply hidden balances or autonomous confidential settlement.
- The beneficiary must have and supply a matching token destination owned by its
  signer for token claims. Vault V0 does not create that destination during
  claim.
- A claim moves the entire spendable custody balance, including unsolicited
  deposits. For SOL, the custody rent reserve remains until post-claim closure;
  for tokens, token-account rent remains until closure.
- Transaction fees, account rent, token economics, and extension-specific costs
  can make small deposits uneconomic. A transferred token amount may not imply a
  stable fiat value.

## Operations and security

- RPC failure, congestion, expired blockhashes, depleted fee payers, beneficiary
  key loss, or program bugs can delay or prevent activation, recovery, or claim.
- Vault V0 does not discover beneficiaries, notify them, verify real-world
  identity, store keys, rotate compromised keys automatically, or recover a lost
  owner/beneficiary key.
- Devnet is resettable and valueless. Devnet transactions demonstrate only the
  tested deployment and toolchain, not mainnet readiness.
- Model tests cannot validate PDA constraints, account ownership, CPI wiring,
  transaction construction, rent behavior, concurrency, or deployed bytecode.
  Validator/devnet tests must cover those properties.
- Upgradeability is an operational trust assumption unless a specific deployed
  program's upgrade authority is disclosed and independently verified.

These artifacts are not an audit, formal verification, legal instrument,
mainnet-readiness review, or guarantee of fund safety. Before holding real value,
the program needs reproducible builds, deployed-binary verification, explicit
upgrade-governance disclosure, adversarial validator tests, dependency review,
incident procedures, and an independent security audit.
